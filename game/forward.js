// The game's old address (sakura.html) leads to its one address, index.html (GAME-09), with the query and the fragment: links that were passed on
// (a mode, a place, an invitation `#room=`) keep working. The page's meta refresh is the fallback when this script does not run; it loses both.
location.replace('index.html' + location.search + location.hash);
