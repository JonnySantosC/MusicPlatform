// The page guests see on their phone. Self-contained, and builds everything
// with textContent so song names can never run as code.
export const JAM_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Monkey Jam</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font: 16px/1.4 system-ui, sans-serif; color: #fff; background: #12142a; }
  main { max-width: 560px; margin: 0 auto; padding: 16px; }
  h1 { margin: 4px 0 12px; font-size: 1.5rem; }
  h2 { margin: 20px 0 8px; font-size: 1rem; }
  input { width: 100%; padding: 12px 14px; margin-bottom: 8px; border-radius: 12px; border: 1px solid #444a75; background: #1b1e3b; color: #fff; font-size: 1rem; }
  button { padding: 10px 16px; border: 0; border-radius: 999px; background: #fff; color: #0a0a0f; font-weight: 700; font-size: .9rem; }
  button:disabled { opacity: .55; }
  ul { list-style: none; margin: 0; padding: 0; }
  li { display: flex; align-items: center; gap: 10px; padding: 8px; margin-bottom: 6px; border-radius: 12px; background: #1b1e3b; }
  li img { width: 48px; height: 48px; border-radius: 8px; object-fit: cover; flex: none; }
  .text { flex: 1; min-width: 0; }
  .text div { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .sub { font-size: .8rem; opacity: .7; }
  #status { min-height: 1.4em; font-size: .85rem; color: #a5b4fc; }
</style>
</head>
<body>
<main>
  <h1>Monkey Jam</h1>
  <div class="sub" data-t>Now playing</div>
  <div id="now">&hellip;</div>
  <h2 data-t>Add a song</h2>
  <input id="name" maxlength="30" placeholder="Your name" autocomplete="nickname">
  <form id="form">
    <input id="q" maxlength="100" placeholder="Search for a song or artist" enterkeyhint="search">
  </form>
  <div id="status" role="status"></div>
  <ul id="results"></ul>
  <h2 data-t>Up next</h2>
  <ul id="queue"></ul>
</main>
<script>
  const base = location.pathname.replace(/\\/$/, "");
  const $ = (id) => document.getElementById(id);
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const say = (text) => { $("status").textContent = text; };
  // Each guest reads it in the language of their own phone.
  const spanish = /^es\\b/i.test(navigator.language || "");
  const ES = {
    "Now playing": "Sonando ahora",
    "Add a song": "Agrega una canción",
    "Up next": "A continuación",
    "Your name": "Tu nombre",
    "Search for a song or artist": "Busca una canción o un artista",
    "Searching...": "Buscando...",
    "Search failed.": "La búsqueda falló.",
    "Search failed. Try again.": "La búsqueda falló. Inténtalo de nuevo.",
    "Nothing found.": "No se encontró nada.",
    "Add": "Agregar",
    "Added": "Agregada",
    "Could not add it.": "No se pudo agregar.",
    "That song could not be added.": "No se pudo agregar esa canción.",
    "The queue is full.": "La fila está llena.",
    "That's a lot of songs. Wait a minute.": "Son muchas canciones. Espera un minuto.",
    "A guest": "Un invitado",
    "Unknown Artist": "Artista desconocido",
    "Slow down a little and try again.": "Espera un momento e inténtalo de nuevo.",
    "Too many requests at once. Try again in a moment.": "Demasiadas solicitudes a la vez. Inténtalo en un momento.",
    "Type something to search for.": "Escribe algo para buscar.",
    "Nothing yet. Add the first song!": "Todavía nada. ¡Agrega la primera canción!",
    "The Jam has ended.": "El Jam terminó.",
  };
  const t = (english) => (spanish && ES[english]) || english;
  if (spanish) {
    document.documentElement.lang = "es";
    for (const node of document.querySelectorAll("[data-t]")) node.textContent = t(node.textContent);
    for (const node of document.querySelectorAll("input")) node.placeholder = t(node.placeholder);
  }
  try { $("name").value = localStorage.getItem("monkey-jam-name") || ""; } catch {}
  $("name").addEventListener("change", () => {
    try { localStorage.setItem("monkey-jam-name", $("name").value); } catch {}
  });

  function row(song, withArt) {
    const item = el("li");
    if (withArt) {
      const art = el("img");
      art.src = "https://i.ytimg.com/vi/" + encodeURIComponent(song.id) + "/mqdefault.jpg";
      art.alt = "";
      item.append(art);
    }
    const text = el("div", "text");
    text.append(el("div", "", song.title), el("div", "sub", t(song.artist)));
    item.append(text);
    return item;
  }

  $("form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const q = $("q").value.trim();
    if (!q) return;
    say(t("Searching..."));
    $("results").replaceChildren();
    try {
      const res = await fetch(base + "/search?q=" + encodeURIComponent(q));
      const data = await res.json();
      if (!res.ok) throw new Error(t(data.error || "Search failed."));
      say(data.results.length ? "" : t("Nothing found."));
      for (const song of data.results) {
        const item = row(song, true);
        const add = el("button", "", t("Add"));
        add.addEventListener("click", async () => {
          add.disabled = true;
          try {
            const sent = await fetch(base + "/add", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...song, name: $("name").value }),
            });
            const reply = await sent.json();
            if (!sent.ok) throw new Error(t(reply.error || "Could not add it."));
            add.textContent = t("Added");
            say(t("Added") + ' "' + song.title + '"');
          } catch (err) {
            add.disabled = false;
            say(err.message);
          }
        });
        item.append(add);
        $("results").append(item);
      }
    } catch (err) {
      say(err.message);
    }
  });

  // Every 4 seconds while the Jam answers. Once it stops, less and less
  // often, down to once a minute, so a page left open does not drain the phone.
  let misses = 0;
  let next = 0;
  async function refresh() {
    clearTimeout(next);
    // Not while the page is put away: it asks again when looked at.
    if (document.hidden) return;
    try {
      const res = await fetch(base + "/state");
      if (!res.ok) throw new Error();
      const state = await res.json();
      $("now").textContent = state.nowPlaying
        ? state.nowPlaying.title + " - " + state.nowPlaying.artist
        : t("Nothing yet. Add the first song!");
      $("queue").replaceChildren(...state.queue.map((song) => row(song, false)));
      misses = 0;
    } catch {
      misses += 1;
      $("now").textContent = t("The Jam has ended.");
    }
    clearTimeout(next);
    next = setTimeout(refresh, Math.min(60000, 4000 * 2 ** misses));
  }
  document.addEventListener("visibilitychange", () => document.hidden || refresh());
  refresh();
</script>
</body>
</html>`;
