/** A small made-up shop page with common mistakes, so people can try the checker. */
export const samplePage = `<!doctype html>
<html>
<head>
<title>Home</title>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<script src="https://cdn.example.com/slider.js"></script>
</head>
<body>
<div id="menu"><a href="#">Shop</a> <a href="/cart"><svg viewBox="0 0 10 10"></svg></a></div>
<h1>Nile Lamps</h1>
<h3>Handmade lamps from Cairo</h3>
<img src="http://example.com/brass.jpg">
<img src="/glass.jpg" alt="Blue glass lamp" width="400" height="300">
<form action="https://example.com/subscribe">
<input type="email" placeholder="Your email">
<button>Send me offers</button>
</form>
<div id="menu">© Nile Lamps</div>
</body>
</html>`;
