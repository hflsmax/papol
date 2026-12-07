// A paper's PDF is fetched at an address Papol signed, which is all the
// file asks for. From the Mac app the address is on another origin, and
// sending a session credential there makes the browser require
// Access-Control-Allow-Credentials, which the file's answer does not carry.
export function pdfFetchCredentials(href, origin = window.location.origin) {
  return new URL(href, origin).origin === origin ? 'include' : 'omit';
}
