// The page guests see on their phone. Self-contained, and builds everything
// with textContent so song names can never run as code.
export const JAM_PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Aura Jam</title>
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
  <h1>Aura Jam</h1>
  <div class="sub">Now playing</div>
  <div id="now">&hellip;</div>
  <h2>Add a song</h2>
  <input id="name" maxlength="30" placeholder="Your name" autocomplete="nickname">
  <form id="form">
    <input id="q" maxlength="100" placeholder="Search for a song or artist" enterkeyhint="search">
  </form>
  <div id="status" role="status"></div>
  <ul id="results"></ul>
  <h2>Up next</h2>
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
  try { $("name").value = localStorage.getItem("aura-jam-name") || ""; } catch {}
  $("name").addEventListener("change", () => {
    try { localStorage.setItem("aura-jam-name", $("name").value); } catch {}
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
    text.append(el("div", "", song.title), el("div", "sub", song.artist));
    item.append(text);
    return item;
  }

  $("form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const q = $("q").value.trim();
    if (!q) return;
    say("Searching...");
    $("results").replaceChildren();
    try {
      const res = await fetch(base + "/search?q=" + encodeURIComponent(q));
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Search failed.");
      say(data.results.length ? "" : "Nothing found.");
      for (const song of data.results) {
        const item = row(song, true);
        const add = el("button", "", "Add");
        add.addEventListener("click", async () => {
          add.disabled = true;
          try {
            const sent = await fetch(base + "/add", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ ...song, name: $("name").value }),
            });
            const reply = await sent.json();
            if (!sent.ok) throw new Error(reply.error || "Could not add it.");
            add.textContent = "Added";
            say('Added "' + song.title + '"');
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

  async function refresh() {
    try {
      const res = await fetch(base + "/state");
      if (!res.ok) throw new Error();
      const state = await res.json();
      $("now").textContent = state.nowPlaying
        ? state.nowPlaying.title + " - " + state.nowPlaying.artist
        : "Nothing yet. Add the first song!";
      $("queue").replaceChildren(...state.queue.map((song) => row(song, false)));
    } catch {
      $("now").textContent = "The Jam has ended.";
    }
  }
  refresh();
  setInterval(refresh, 4000);
</script>
</body>
</html>`;
