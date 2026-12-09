async function test() {
  const search = await fetch('http://localhost:8787/v1/yt/search?q=bad%20bunny');
  const { tracks } = await search.json();
  const id = tracks[0]?.id;
  if (!id) return console.log('no tracks');
  const videoId = id.replace('yt:', '');
  console.log('Testing stream for:', videoId);
  const stream = await fetch('http://localhost:8787/v1/yt/stream?id=' + encodeURIComponent(videoId), { method: 'HEAD' });
  console.log('Status:', stream.status);
  console.log('Content-Type:', stream.headers.get('content-type'));
}
test().catch(console.error);