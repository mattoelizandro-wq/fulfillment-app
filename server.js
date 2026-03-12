// server.js
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const multer = require('multer');
const XLSX = require('xlsx');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const upload = multer({ dest: 'uploads/' });

// Datos en memoria
let epMap = {};       // EP -> Orden
let meliSet = new Set(); // IDs de ventas MELI
let meliSeller = {};     // ID -> seller
let scanned = new Set(); // IDs escaneados

app.use(express.static(__dirname));

// Subir Enviopack
app.post('/upload-envio', upload.single('file'), (req,res)=>{
    const workbook = XLSX.readFile(req.file.path);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet);
    rows.forEach(r=>{
        const ep = r["Envío"] || r["Envio"];
        const orden = r["Orden"];
        if(ep && orden) epMap[ep.toString().trim()] = orden.toString().trim();
    });
    res.send({ok:true, count: Object.keys(epMap).length});
});

// Subir ventas MELI
app.post('/upload-meli', upload.single('file'), (req,res)=>{
    const seller = req.body.seller;
    const workbook = XLSX.readFile(req.file.path);
    const sheet = workbook.Sheets[workbook.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet);
    const headers = Object.keys(rows[0]);
    const ventaColumn = headers.find(h=>h.toLowerCase().includes("venta"));
    rows.forEach(r=>{
        const value = r[ventaColumn];
        if(value){
            const text = value.toString();
            const match = text.match(/\d{10,}/);
            if(match){
                const id = match[0];
                meliSet.add(id);
                meliSeller[id] = seller;
            }
        }
    });
    res.send({ok:true, count: meliSet.size});
});

// Escaneo de operario
io.on('connection', socket=>{
    console.log('Nuevo cliente conectado');

    // Mandar estado inicial
    socket.emit('update', {
        total: meliSet.size,
        scanned: scanned.size,
        epMap, meliSet: Array.from(meliSet), meliSeller
    });

    socket.on('scan', ep=>{
        const result = {};
        const meliID = epMap[ep];
        if(!meliID){
            result.status = 'NO ENCONTRADO';
        } else if(scanned.has(meliID)){
            result.status = 'YA ESCANEADO';
        } else {
            scanned.add(meliID);
            result.status = meliSet.has(meliID) ? 'DENTRO DEL CORTE' : 'FUERA DEL CORTE';
            result.seller = meliSeller[meliID] || '';
        }
        io.emit('update', {
            total: meliSet.size,
            scanned: scanned.size,
            epMap, meliSet: Array.from(meliSet), meliSeller
        });
        socket.emit('scanResult', result);
    });
});

const PORT = 3000;
server.listen(PORT, ()=>console.log(`Servidor corriendo en http://localhost:${PORT}`));