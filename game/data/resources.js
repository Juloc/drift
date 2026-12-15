// Assets are served by the current origin under /game or /play.
export const asset = (path) => path;
export async function data(path) {
  const response = await fetch(asset(path));
  if (!response.ok) throw Error(path);
  return response.json();
}
