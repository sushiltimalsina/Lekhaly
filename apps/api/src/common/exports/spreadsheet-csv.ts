export function protectSpreadsheetText(text: string) {
  if (/^[\s\u0000-\u001f]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(text)) return "'" + text;
  return text;
}
