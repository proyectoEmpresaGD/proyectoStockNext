import { Router } from 'express';
import { StockController } from '../controllers/stock.js';
import { requireRouteAccess } from '../middlewares/requireRouteAccess.js';
import { requireStockWriteAccess } from '../middlewares/requireStockWriteAccess.js';

export const createStockRouter = () => {
    const stockRouter = Router();
    const stockController = new StockController();

    const requirePurchasingRole = requireRouteAccess('/stock-alerts', 'compras');

    stockRouter.get('/control-stock/filters', requirePurchasingRole, stockController.getControlStockFilters.bind(stockController));
    stockRouter.get('/control-stock/suggestions', requirePurchasingRole, stockController.searchControlStockProducts.bind(stockController));
    stockRouter.get('/control-stock', requirePurchasingRole, stockController.getControlStock.bind(stockController));
    stockRouter.post('/control-stock/validate-products', requirePurchasingRole, stockController.validateControlStockProducts.bind(stockController));

    // Consulta acotada de stock desde fichas de clientes.
    stockRouter.post('/client-products', requireRouteAccess('/clients', 'comercial', 'administracion', 'decoandyou', 'ventas'), stockController.getClientProductStock.bind(stockController));

    stockRouter.get('/', stockController.getAll.bind(stockController));

    // ✅ endpoint fechas (ANTES de "/:codprodu")
    stockRouter.get('/fechas', stockController.getFechas.bind(stockController));

    stockRouter.post('/', requireStockWriteAccess, stockController.create.bind(stockController));
    stockRouter.get('/alerts', stockController.getLowStockAlerts.bind(stockController));
    stockRouter.get('/entradas/stock-totales', requireRouteAccess('/entradas', 'ventas', 'administracion'), stockController.getTotalesParaEntradas.bind(stockController));
    stockRouter.get('/entradas/lotes/:codprodu', requireRouteAccess('/entradas', 'ventas', 'administracion'), stockController.getLotesParaEntradas.bind(stockController));
    stockRouter.get('/entradas/diagnostico', requireRouteAccess('/entradas', 'ventas', 'administracion'), stockController.getDiagnosticoEntradas.bind(stockController));
    stockRouter.get('/entradas/recepciones', requireRouteAccess('/entradas', 'ventas', 'administracion'), stockController.getRecepcionesCompra.bind(stockController));
    stockRouter.get('/entradas', stockController.getEntradas.bind(stockController));
    stockRouter.get('/producto/:codprodu', stockController.getByCodprodu.bind(stockController));

    stockRouter.get('/:codprodu', stockController.getById.bind(stockController));
    stockRouter.patch('/:codprodu', requireStockWriteAccess, stockController.update.bind(stockController));
    stockRouter.delete('/:codprodu', requireStockWriteAccess, stockController.delete.bind(stockController));

    return stockRouter;
};
