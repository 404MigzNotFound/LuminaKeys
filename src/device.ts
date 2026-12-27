// Android browsers may omit the coarse memory hint. Fall back to core
// count only on touch hardware, so a desktop without the hint is unchanged.
export function limitedMemory(device: Navigator & { deviceMemory?: number } = navigator) {
  return device.deviceMemory !== undefined ? device.deviceMemory <= 4 :
    device.maxTouchPoints > 0 && device.hardwareConcurrency <= 4
}
