"""Convert Deezer's two-stem checkpoint into a static browser inference graph.

Run only at build time. TensorFlow reads the public checkpoint, without
executing a saved computation graph or processing any user recordings.
"""
import base64
import hashlib
import io
import json
from pathlib import Path
import re
import tarfile
import tempfile
import time
from urllib.request import urlopen

import numpy as np
import tensorflow as tf
import onnx
from onnx import TensorProto as T, helper as h, numpy_helper as nh

out = Path("public/stems-v1")
out.mkdir(exist_ok=True, parents=True)
source = "https://github.com/deezer/spleeter/releases/download/v1.4.0/"


def download(url):
    for attempt in range(4):
        try:
            with urlopen(url, timeout=120) as response:
                return response.read()
        except OSError:
            if attempt == 3:
                raise
            time.sleep(3 * (attempt + 1))


def extract_weights(folder):
    sha = json.loads(download(source + "checksum.json"))["2stems"]
    data = download(source + "2stems.tar.gz")
    if hashlib.sha256(data).hexdigest() != sha:
        raise ValueError("Spleeter archive failed validation")
    print("Verified two-stem archive", sha)
    with tarfile.open(fileobj=io.BytesIO(data)) as archive:
        for member in archive:
            name = Path(member.name).name
            if member.isfile() and re.fullmatch(r"[\w.-]+\.(index|data-\d+-of-\d+)", name):
                (folder / name).write_bytes(archive.extractfile(member).read())
    return tf.train.load_checkpoint(str(next(folder.glob("*.index")).with_suffix("")))


def convert(reader):
    variables = reader.get_variable_to_shape_map()

    def layers(kind, param, count):
        pattern = re.compile(r"(?:.*/)?" + kind + r"(?:_(\d+))?/" + param + "$")
        names = []
        for key in variables:
            match = pattern.fullmatch(key)
            if match:
                names.append((int(match.group(1) or 0), key.rsplit("/", 1)[0]))
        assert len(names) == count, (kind, names, sorted(variables)[:20])
        return [name for _, name in sorted(names)]

    conv = layers("conv2d", "kernel", 14)
    deconv = layers("conv2d_transpose", "kernel", 12)
    norm = layers("batch_normalization", "gamma", 24)
    nodes, weights = [], []

    def op(kind, *inputs, **attrs):
        key = "n" + str(len(nodes))
        nodes.append(h.make_node(kind, list(inputs), [key], **attrs))
        return key

    def param(name, kernel=False):
        value = reader.get_tensor(name)
        if kernel:
            # TF uses HWIO for convolution and HWOI for the transposed layers.
            value = value.transpose(3, 2, 0, 1).astype("<f2")
        assert np.isfinite(value).all()
        key = "w" + str(len(weights))
        weights.append(nh.from_array(value, key))
        return op("Cast", key, to=T.FLOAT) if kernel else key

    def convolution(x, layer, transpose=False, final=False):
        args = [x, param(layer + "/kernel", True), param(layer + "/bias")]
        if final:
            return op("Conv", *args, pads=[3]*4, dilations=[2, 2])
        # TensorFlow SAME with stride 2 pads the trailing edge by one more.
        return op("ConvTranspose" if transpose else "Conv", *args,
                  strides=[2, 2], pads=[1, 1, 2, 2])

    def batch(x, layer):
        return op("BatchNormalization", x, *[param(layer + "/" + k) for k in
                  ["gamma", "beta", "moving_mean", "moving_variance"]], epsilon=.001)

    def network(stem):
        x = "mix"
        skip = []
        for i in range(6):
            x = convolution(x, conv[7*stem+i])
            # The published U-Net skips from raw convolutions. Its sixth
            # convolution feeds the decoder directly, before activation.
            if i < 5:
                skip.append(x)
                x = op("LeakyRelu", batch(x, norm[12*stem+i]), alpha=.2)
        for i in range(6):
            x = convolution(x, deconv[6*stem+i], transpose=True)
            x = batch(op("Relu", x), norm[12*stem+6+i])
            if i < 5:
                x = op("Concat", skip.pop(), x, axis=1)
        mask = op("Sigmoid", convolution(x, conv[7*stem+6], final=True))
        return op("Mul", mask, mask)

    vocal, music = network(0), network(1)
    weights.append(nh.from_array(np.array(1e-10, dtype="float32"), "epsilon"))
    nodes.append(h.make_node("Div", [music, op("Add", op("Add", vocal, music), "epsilon")], ["mask"]))
    shape = [1, 2, "frames", 1024]
    graph = h.make_graph(nodes, "Spleeter two-stem accompaniment",
                         [h.make_tensor_value_info("mix", T.FLOAT, shape)],
                         [h.make_tensor_value_info("mask", T.FLOAT, shape)], weights)
    model = h.make_model(graph, opset_imports=[h.make_opsetid("", 17)], ir_version=9)
    onnx.checker.check_model(model)
    onnx.save(model, out / "music.onnx")
    print("Converted both U-Nets:", (out / "music.onnx").stat().st_size, "bytes")


def runtime():
    meta = json.loads(download("https://registry.npmjs.org/onnxruntime-web/1.22.0"))["dist"]
    payload = download(meta["tarball"])
    integrity = "sha512-" + base64.b64encode(hashlib.sha512(payload).digest()).decode()
    if integrity != meta["integrity"]:
        raise ValueError("ONNX Runtime package failed validation")
    with tarfile.open(fileobj=io.BytesIO(payload)) as archive:
        for name in ["ort.wasm.min.mjs", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]:
            (out / name).write_bytes(archive.extractfile("package/dist/" + name).read())
    for name in ["LICENSE", "ThirdPartyNotices.txt"]:
        (out / (name if name.endswith(".txt") else "ort-license.txt")).write_bytes(
            download("https://raw.githubusercontent.com/microsoft/onnxruntime/v1.22.0/" + name))
    print("ONNX Runtime Web ready",integrity)


with tempfile.TemporaryDirectory() as temp:
    convert(extract_weights(Path(temp)))
runtime()
