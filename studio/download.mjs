// SPDX-License-Identifier: MIT
export function downloadBlob(blob, filename) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  link.click();
}
