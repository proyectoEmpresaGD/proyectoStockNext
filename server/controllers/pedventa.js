import { PedVentaModel } from '../models/Postgres/pedventa.js';
import { ensureClientAccess, normalizeUserClientAccess } from '../utils/clientPortfolioAccess.js';
import { canViewClientHInvoices } from '../utils/clientInvoiceSeriesAccess.js';

export class PedVentaController {



    async getAll(req, res) {
        try {
            const pedidos = await PedVentaModel.getAll({ ...normalizeUserClientAccess(req.user), canViewHInvoices: canViewClientHInvoices(req.user) });
            res.setHeader('Cache-Control', 'no-store');
            if (pedidos) {
                res.json(pedidos);
            } else {
                res.status(404).json({ message: 'No orders found' });
            }
        } catch (error) {
            console.error('[pedventa]', error?.code || error?.name || 'ERROR');
            res.status(500).json({ error: 'No se pudo completar la operación de pedidos.' });
        }
    }

    async getCount(req, res) {
        try {
            const total = await PedVentaModel.getCount({ ...normalizeUserClientAccess(req.user), canViewHInvoices: canViewClientHInvoices(req.user) });
            res.setHeader('Cache-Control', 'no-store');
            return res.json({ total });
        } catch (error) {
            console.error('[pedventa/count]', error?.code || error?.name || 'ERROR');
            return res.status(500).json({ message: 'No se pudo consultar el total de pedidos.' });
        }
    }

    async getByClient(req, res) {
        try {
            const { codclien } = req.params;
            if (!await ensureClientAccess(req, res, codclien, { clientConsultation: true })) return;
            const { ejercicio } = req.query;           // <-- nuevo
            const ventas = await PedVentaModel.getByClient({
                codclien, ejercicio, canViewHInvoices: canViewClientHInvoices(req.user, { clientConsultation: true }),
            });

            // Un cliente existente puede no tener pedidos/ventas en pedventa.
            // Eso no es un recurso inexistente: devolvemos una colección vacía con 200.
            res.setHeader('Cache-Control', 'no-store');
            res.json(ventas);
        } catch (error) {
            console.error('[pedventa]', error?.code || error?.name || 'ERROR');
            res.status(500).json({ error: 'No se pudo completar la operación de pedidos.' });
        }
    }


    async create(req, res) {
        try {
            if (!req.body?.codclien) return res.status(400).json({ message: 'Indica el cliente del pedido.' });
            if (!await ensureClientAccess(req, res, req.body.codclien)) return;
            const newVenta = await PedVentaModel.create({ input: req.body });
            res.status(201).json(newVenta);
        } catch (error) {
            console.error('[pedventa]', error?.code || error?.name || 'ERROR');
            res.status(400).json({ error: 'No se pudo guardar el pedido. Comprueba los campos.' });
        }
    }

    async update(req, res) {
        try {
            const { id } = req.params;
            const owner = await PedVentaModel.getClientCodeById(id);
            if (!owner) return res.status(404).json({ message: 'Sale not found' });
            if (!await ensureClientAccess(req, res, owner)) return;
            if (req.body?.codclien && String(req.body.codclien) !== String(owner)) {
                return res.status(400).json({ message: 'No se permite cambiar el cliente del pedido.' });
            }
            const { codclien: _clientCode, ...editable } = req.body || {};
            const updatedVenta = await PedVentaModel.update({ id, input: editable });
            if (updatedVenta) {
                res.json(updatedVenta);
            } else {
                res.status(404).json({ message: 'Sale not found' });
            }
        } catch (error) {
            console.error('[pedventa]', error?.code || error?.name || 'ERROR');
            res.status(400).json({ error: 'No se pudo guardar el pedido. Comprueba los campos.' });
        }
    }

    async delete(req, res) {
        try {
            const { id } = req.params;
            const owner = await PedVentaModel.getClientCodeById(id);
            if (!owner) return res.status(404).json({ message: 'Sale not found' });
            if (!await ensureClientAccess(req, res, owner)) return;
            const result = await PedVentaModel.delete({ id });
            if (result) {
                res.json({ message: 'Sale deleted' });
            } else {
                res.status(404).json({ message: 'Sale not found' });
            }
        } catch (error) {
            console.error('[pedventa]', error?.code || error?.name || 'ERROR');
            res.status(500).json({ error: 'No se pudo completar la operación de pedidos.' });
        }
    }




}
