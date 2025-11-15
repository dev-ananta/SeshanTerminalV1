// Load xterm.js from CDN
const term = new Terminal({
    cursorBlink: true,
    rows: 30,
    cols: 100
});

term.open(document.getElementById("terminal"));
term.focus();

// WebSocket connection
const socket = new WebSocket(`ws://${window.location.host}/ws`);

socket.onopen = () => {
    term.write("Connected to Seshan Terminal\r\n");
};

socket.onmessage = (event) => {
    term.write(event.data);
};

term.onData((data) => {
    socket.send(data);
});
