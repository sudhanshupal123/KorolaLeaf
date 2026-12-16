const http = require('http');
const fs = require('fs');
const path = require('path');

const BASE_DIR = path.resolve(__dirname, '..');
const ORDER_JSON_FILE = path.join(BASE_DIR, 'Details', 'Json', 'OrderData.json');
const PORT = Number(process.env.PORT) || 5000;

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
};

function ensureOrderJson() {
    fs.mkdirSync(path.dirname(ORDER_JSON_FILE), { recursive: true });
    if (!fs.existsSync(ORDER_JSON_FILE)) {
        fs.writeFileSync(ORDER_JSON_FILE, '[]\n', 'utf-8');
        return [];
    }
    try {
        const parsed = JSON.parse(fs.readFileSync(ORDER_JSON_FILE, 'utf-8'));
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
}

function saveOrdersJson(orders) {
    fs.writeFileSync(ORDER_JSON_FILE, JSON.stringify(orders, null, 2) + '\n', 'utf-8');
}

function formatNow() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return (
        d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
        pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds())
    );
}

function appendOrderToJson(orderData) {
    const orders = ensureOrderJson();
    const lastIndex = orders.length > 0 ? Number(orders[orders.length - 1].indexNumber) : 0;
    const indexNumber = Number.isFinite(lastIndex) && lastIndex > 0 ? lastIndex + 1 : orders.length + 1;

    const items = Array.isArray(orderData.items) ? orderData.items : [];
    const totalQuantity = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
    const totalPrice = items.reduce(
        (sum, item) => sum + (Number(item.price) || 0) * (Number(item.quantity) || 0),
        0
    );

    const entry = {
        indexNumber,
        fullName: String(orderData.fullName || '').trim(),
        phone: String(orderData.phone || '').trim(),
        city: String(orderData.city || '').trim(),
        state: String(orderData.state || '').trim(),
        pincode: String(orderData.pincode || '').trim(),
        address: String(orderData.address || '').trim(),
        items,
        totalQuantity,
        totalPrice,
        orderTime: orderData.orderTime || formatNow(),
    };
    orders.push(entry);
    saveOrdersJson(orders);
    return indexNumber;
}

function sendJson(res, statusCode, payload) {
    const body = JSON.stringify(payload);
    res.writeHead(statusCode, {
        'Content-Type': 'application/json; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end(body);
}

const server = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];

    if (req.method === 'OPTIONS') {
        res.writeHead(204, {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
            'Access-Control-Allow-Headers': 'Content-Type',
        });
        res.end();
        return;
    }

    if (req.method === 'POST' && urlPath === '/api/order') {
        let raw = '';
        req.on('data', (chunk) => {
            raw += chunk;
            if (raw.length > 1e6) req.destroy();
        });
        req.on('end', () => {
            let data;
            try {
                data = JSON.parse(raw);
            } catch (err) {
                sendJson(res, 400, { error: `Invalid JSON: ${err.message}` });
                return;
            }

            const required = ['fullName', 'phone', 'city', 'state', 'pincode', 'address'];
            const missing = required.some((k) => !String(data[k] || '').trim());
            if (missing || !Array.isArray(data.items) || data.items.length === 0) {
                sendJson(res, 400, { error: 'Missing required order fields or items' });
                return;
            }

            try {
                const indexNumber = appendOrderToJson(data);
                sendJson(res, 200, { ok: true, indexNumber });
            } catch (err) {
                sendJson(res, 500, { error: `Failed to save order: ${err.message}` });
            }
        });
        return;
    }

    if (req.method === 'GET') {
        const relPath = urlPath === '/' ? 'index.html' : decodeURIComponent(urlPath).replace(/^\/+/, '');
        const filePath = path.normalize(path.join(BASE_DIR, relPath));
        if (!filePath.startsWith(BASE_DIR)) {
            res.writeHead(403);
            res.end('Forbidden');
            return;
        }
        fs.readFile(filePath, (err, content) => {
            if (err) {
                res.writeHead(404);
                res.end('Not found');
                return;
            }
            const ext = path.extname(filePath).toLowerCase();
            res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
            res.end(content);
        });
        return;
    }

    res.writeHead(405);
    res.end('Method not allowed');
});

ensureOrderJson();

server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
        console.log(`Order server already running on http://127.0.0.1:${PORT}`);
        process.exit(0);
    }
    throw err;
});

server.listen(PORT, '127.0.0.1', () => {
    console.log(`Order server running at http://127.0.0.1:${PORT}`);
    console.log(`Saving orders to ${ORDER_JSON_FILE}`);
});
