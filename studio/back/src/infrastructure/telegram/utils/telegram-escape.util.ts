/** Экранирование под parse_mode=HTML. */
export const escapeHtml = (text: string) =>
    String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
