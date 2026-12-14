// No parameters opens the sunset race. Keep every existing map, replay and debug URL intact.
if (location.search || location.hash) await import('./main.js');
else location.replace('sakura.html');
