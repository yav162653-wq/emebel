export function matchesProductImageSignature(
  contentType: string,
  bytes: Uint8Array,
): boolean {
  const startsWith = (...expected: number[]) =>
    expected.every((value, index) => bytes[index] === value);
  switch (contentType) {
    case "image/jpeg":
      return startsWith(0xff, 0xd8, 0xff);
    case "image/png":
      return startsWith(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case "image/webp":
      return startsWith(0x52, 0x49, 0x46, 0x46)
        && bytes[8] === 0x57
        && bytes[9] === 0x45
        && bytes[10] === 0x42
        && bytes[11] === 0x50;
    case "image/avif":
      return bytes[4] === 0x66
        && bytes[5] === 0x74
        && bytes[6] === 0x79
        && bytes[7] === 0x70
        && (
          (bytes[8] === 0x61 && bytes[9] === 0x76 && bytes[10] === 0x69 && bytes[11] === 0x66)
          || (bytes[8] === 0x61 && bytes[9] === 0x76 && bytes[10] === 0x69 && bytes[11] === 0x73)
        );
    default:
      return false;
  }
}
