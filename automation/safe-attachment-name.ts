/** User-controlled filenames must never choose a runner filesystem path. */
export function safeAttachmentName(name: string): string {
  const base = name.split(/[\\/]/).at(-1) ?? '';
  const clean = base.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-120);
  return clean && !/^\.+$/.test(clean) ? clean : 'attachment';
}
