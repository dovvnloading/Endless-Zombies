// The Pages build fills in content revisions for assets selected at runtime.
const revisions = /* asset revisions */ {};

export function assetUrl(file) {
  const url = new URL('../assets/' + file, import.meta.url);
  if (Object.hasOwn(revisions, file)) url.searchParams.set('v', revisions[file]);
  return url;
}
