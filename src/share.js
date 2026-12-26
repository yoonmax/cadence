export function download(blob, filename) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}

// Offers the system's share sheet where there is one, and otherwise saves the file or copies
// the link. Resolves to what happened: 'shared', 'saved', 'copied', 'cancelled' or 'failed'.
export async function share({ files = [], title, text, url }) {
  const offer = files.length ? { files, title, text, url } : { title, text, url };
  const phone = matchMedia('(pointer: coarse)').matches;
  if (phone && navigator.canShare?.(offer)) {
    try {
      await navigator.share(offer);
      return 'shared';
    } catch (error) {
      if (error.name === 'AbortError') return 'cancelled';
    }
  }
  if (files.length) {
    files.forEach((file) => download(file, file.name));
    return 'saved';
  }
  try {
    await navigator.clipboard.writeText(url ?? text);
    return 'copied';
  } catch {
    return 'failed';
  }
}
