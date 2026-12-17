import XLSX from 'xlsx-js-style';
import { ClienteModel } from '../models/Postgres/clients.js';
import { ProductModel } from '../models/Postgres/productos.js';
import { StockModel } from '../models/Postgres/stock.js';
import { loadClientCatalogData, buildClientCatalogWorkbook } from '../services/clientCatalogExcel.js';
import { ClientPurchasesModel } from '../models/Postgres/clientPurchases.js';
import { ensureClientAccess } from '../utils/clientPortfolioAccess.js';
import { canViewClientHInvoices } from '../utils/clientInvoiceSeriesAccess.js';

export class ClientPurchasesController {
    async exportCatalog(req, res) {
        try {
            const codclien = String(req.params.codclien || '').trim();
            if (!codclien || codclien.length > 100) {
                return res.status(400).json({ message: 'Código de cliente no válido.' });
            }
            if (!await ensureClientAccess(req, res, codclien, { clientConsultation: true })) return;
            const client = await ClienteModel.getById({ codclien });
            if (!client) return res.status(404).json({ message: 'Cliente no encontrado.' });
            const brands = await loadClientCatalogData({
                codclien, canViewHInvoices: canViewClientHInvoices(req.user, { clientConsultation: true }),
                productModel: ProductModel, purchaseModel: ClientPurchasesModel, stockModel: StockModel,
            });
            const book = buildClientCatalogWorkbook(XLSX, client, brands);
            const buffer = XLSX.write(book, { type: 'buffer', bookType: 'xlsx' });
            const safeCode = codclien.replace(/[^a-zA-Z0-9_-]/g, '_');
            res.setHeader('Cache-Control', 'no-store');
            res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
            res.setHeader('Content-Disposition', 'attachment; filename="catalogo-' + safeCode + '.xlsx"');
            return res.send(buffer);
        } catch (error) {
            console.error('[clientes/catalogo-excel]', error?.code || error?.name || 'ERROR');
            return res.status(500).json({ message: 'No se ha podido exportar el catálogo.' });
        }
    }

    async getCodesByClient(req, res) {
        try {
            const { codclien } = req.params;
            if (!await ensureClientAccess(req, res, codclien, { clientConsultation: true })) return;
            const codes = await ClientPurchasesModel.getPurchasedCodes(codclien, {
                canViewHInvoices: canViewClientHInvoices(req.user, { clientConsultation: true }),
            });
            res.setHeader('Cache-Control', 'no-store');
            return res.json(codes);
        } catch (error) {
            console.error('Error consultando códigos comprados:', error);
            return res.status(500).json({ message: 'No se pudieron consultar los productos comprados.' });
        }
    }

    async getByClient(req, res) {
        try {
            const { codclien } = req.params;
            if (!await ensureClientAccess(req, res, codclien, { clientConsultation: true })) return;
            const { ejercicio } = req.query;

            const purchases = await ClientPurchasesModel.getByClient({
                codclien,
                ejercicio,
                canViewHInvoices: canViewClientHInvoices(req.user, { clientConsultation: true }),
            });

            res.setHeader('Cache-Control', 'no-store');
            res.json(purchases);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    }
}