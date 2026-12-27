/**
 * Early upload-size guard.
 *
 * `request.formData()` buffers the whole multipart body before a route can
 * inspect `file.size`, so an oversized upload is fully received (and held in
 * memory) before the per-file cap applies. Rejecting on the declared
 * Content-Length first bounds that work. A missing/unparseable header
 * (e.g. chunked encoding) returns false and the existing per-file size
 * checks still apply after parsing.
 */
export function exceedsDeclaredUploadLimit(
  request: Request,
  maxFileBytes: number
): boolean {
  const declared = request.headers.get("content-length");
  if (!declared) return false;
  const length = Number(declared);
  if (!Number.isFinite(length) || length < 0) return false;
  // Allow multipart boundaries/fields overhead above the file cap.
  const overhead = 1024 * 1024;
  return length > maxFileBytes + overhead;
}
