import XLSX from 'xlsx-js-style';
import { ClienteModel } from '../models/Postgres/clients.js';
import { ClientPendingOrdersModel } from '../models/Postgres/clientPendingOrders.js';
import { UserModel } from '../models/Postgres/usuarios.js';
import { validateCliente, validatePartialCliente } from '../schemas/clients.js';
import { normalizeUserClientAccess, resolveClientDirectoryAccess, ensureClientAccess } from '../utils/clientPortfolioAccess.js';
import { canViewClientHInvoices } from '../utils/clientInvoiceSeriesAccess.js';

const COMMERCIAL_ROLE = 'comercial';

const normalizeRepresentativeCodes = (value) => {
    if (Array.isArray(value)) {
        return value.map((item) => String(item).trim()).filter(Boolean);
    }

    if (typeof value === 'string') {
        return value
            .replace(/[{}\"]/g, '')
            .split(',')
            .map((item) => item.trim())
            .filter(Boolean);
    }

    return [];
};

const getCommercialDisplayName = (user) => {
    const fullName = [user?.nombre, user?.apellido1, user?.apellido2]
        .map((value) => String(value || '').trim())
        .filter(Boolean)
        .join(' ');

    return fullName || String(user?.username || '').trim() || 'Comercial asignado';
};

const buildCommercialByRepresentative = (users = []) => {
    const map = new Map();

    users.forEach((user) => {
        const codes = [
            String(user?.codrepre || '').trim(),
            ...normalizeRepresentativeCodes(user?.codrepres),
        ].filter(Boolean);

        codes.forEach((code) => {
            if (!map.has(code)) map.set(code, getCommercialDisplayName(user));
        });
    });

    return map;
};

export class ClienteController {
    async getPendingOrders(req, res) {
        try {
            const { codclien } = req.params;
            if (!await ensureClientAccess(req, res, codclien, { clientConsultation: true })) return;
            const page = Math.min(Math.max(Number.parseInt(req.query.page, 10) || 1, 1), 10000);
            const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 12, 1), 20);
            const exportAll = req.query.format === 'xlsx';
            const result = await ClientPendingOrdersModel.getByClient({ codclien, page, limit, exportAll });
            if (exportAll) {
                const headers = ['Cliente','Ejercicio','Serie','Pedido','Fecha','Referencia','Artículo','Descripción','Solicitado','Servido','Pendiente','Unidad','Entrega','Estado'];
                const rows = result.orders.flatMap(order => order.lineas.filter(line => line.estado ? line.estado === 'P' && (line.pendiente === null || line.pendiente > 0) : line.pendiente === null || line.pendiente > 0).map(line => [String(codclien),order.ejercicio,order.serie,order.numero,order.fecha ? String(new Date(order.fecha).toISOString()).slice(0,10) : '',line.referencia,line.codprodu,line.desprodu,line.cantidad,line.servido,line.pendiente,line.unidad,line.fechaEntrega ? new Date(line.fechaEntrega).toISOString().slice(0,10) : '',line.estado || 'Pendiente']));
                const sheet = XLSX.utils.aoa_to_sheet([headers,...rows]);
                sheet['!autofilter'] = { ref: sheet['!ref'] };
                sheet['!cols'] = headers.map((h,i) => ({wch: i === 7 ? 45 : Math.max(14,h.length+3)}));
                headers.forEach((_,i) => { sheet[XLSX.utils.encode_cell({r:0,c:i})].s = {font:{bold:true,color:{rgb:'FFFFFF'}},fill:{fgColor:{rgb:'243746'}}}; });
                const book = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(book,sheet,'Pendientes');
                res.setHeader('Cache-Control','no-store');
                res.setHeader('Content-Type','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
                res.setHeader('Content-Disposition','attachment; filename="pedidos-pendientes.xlsx"');
                return res.send(XLSX.write(book,{type:'buffer',bookType:'xlsx'}));
            }
            res.setHeader('Cache-Control', 'no-store');
            res.json(result);
        } catch (error) {
            console.error('[clientes/pedidos-pendientes]', error);
            if (error.code === 'PENDING_ORDERS_UNAVAILABLE') {
                return res.status(503).json({ code: error.code, message: error.message });
            }
            return res.status(500).json({ message: 'No se han podido consultar los pedidos pendientes.' });
        }
    }

    async getAll(req, res) {
        try {
            const { page = 1, limit = 10, codpais, codprovi, query, status, cliente } = req.query;
            const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 10, 1), 100);
            const offset = (Math.max(Number.parseInt(page, 10) || 1, 1) - 1) * safeLimit;
            const { codclien, codrepres } = resolveClientDirectoryAccess(req.user, req.query.cartera, { clientConsultation: true });

            // Ambas lecturas son independientes: ejecutarlas a la vez reduce
            // la latencia sin alterar los filtros ni la respuesta del API.
            const filters = { codpais, codprovi, query, status, codclien, codrepres, cliente };
            const [clientes, totalClientes] = await Promise.all([
                ClienteModel.getAll({ ...filters, offset, limit: safeLimit, canViewHInvoices: canViewClientHInvoices(req.user, { clientConsultation: true }) }),
                ClienteModel.getCount(filters),
            ]);

            res.json({ clients: clientes, total: totalClientes });
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    }

    async checkExisting(req, res) {
        try {
            const query = String(req.query.query || '').trim();
            const localidad = String(req.query.localidad || '').trim();
            const limit = Math.min(Math.max(Number(req.query.limit) || 8, 1), 12);

            const normalizedQuery = query
                .normalize('NFD')
                .replace(/[\u0300-\u036f]/g, '')
                .replace(/[^a-zA-Z0-9]/g, '');

            if (normalizedQuery.length < 3) {
                return res.status(400).json({
                    error: 'SEARCH_TOO_SHORT',
                    message: 'Escribe al menos 3 caracteres para comprobar el cliente.',
                });
            }

            const rows = await ClienteModel.checkExisting({ query, localidad, limit });
            const access = normalizeUserClientAccess(req.user);
            const ownClientCodes = new Set(normalizeRepresentativeCodes(access.codclien));
            const ownRepresentativeCodes = new Set(normalizeRepresentativeCodes(access.codrepres));
            const isCommercial = String(req.user?.role || '').trim().toLowerCase() === COMMERCIAL_ROLE;

            const commercialUsers = await UserModel.getCommercialUsers();
            const commercialByRepresentative = buildCommercialByRepresentative(commercialUsers);

            const matches = rows.map((client) => {
                const representativeCode = String(client.codrepre || '').trim();
                const isOwnClient = ownClientCodes.has(String(client.codclien || '').trim())
                    || (representativeCode && ownRepresentativeCodes.has(representativeCode));

                let ownership = 'UNASSIGNED';
                if (representativeCode) {
                    ownership = isCommercial && isOwnClient ? 'OWN' : (isCommercial ? 'OTHER' : 'ASSIGNED');
                } else if (isOwnClient) {
                    ownership = 'OWN';
                }

                return {
                    razclien: client.razclien || 'Cliente sin razón social',
                    localidad: client.localidad || '',
                    codpais: client.codpais || '',
                    ownership,
                    commercialName: representativeCode
                        ? (commercialByRepresentative.get(representativeCode) || 'Otro comercial')
                        : null,
                    openClientCode: ownership === 'OWN' ? client.codclien : null,
                };
            });

            return res.status(200).json({ matches });
        } catch (error) {
            console.error('Error checking client ownership:', error);
            return res.status(500).json({
                error: 'CLIENT_OWNERSHIP_CHECK_FAILED',
                message: 'No se ha podido comprobar el cliente.',
            });
        }
    }

    async getBillingHistory(req, res) {
        try {
            const { codclien } = req.params;
            if (!await ensureClientAccess(req, res, codclien, { clientConsultation: true })) return;
            const history = await ClienteModel.getBillingHistory(codclien, {
                canViewHInvoices: canViewClientHInvoices(req.user, { clientConsultation: true }),
            });
            res.setHeader('Cache-Control', 'no-store');
            res.json(history);
        } catch (error) {
            if (error.code === 'CLIENT_BILLING_SERIES_UNAVAILABLE') {
                return res.status(503).json({
                    code: error.code,
                    message: 'Este histórico no permite filtrar series de facturación de forma segura.',
                });
            }
            res.status(500).json({ error: error.message });
        }
    }

    async getById(req, res) {
        try {
            const { codclien } = req.params;
            if (!await ensureClientAccess(req, res, codclien, { clientConsultation: true })) return;
            const cliente = await ClienteModel.getById({ codclien });

            if (cliente) {
                res.json(cliente);
            } else {
                res.status(404).json({ message: 'Client not found' });
            }
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    }

    async search(req, res) {
        try {
            const { query = '', limit = 10, codpais, codprovi } = req.query;
            const { codclien, codrepres } = resolveClientDirectoryAccess(req.user, req.query.cartera, { clientConsultation: true });

            const results = await ClienteModel.search({
                query,
                limit: Math.min(Math.max(Number.parseInt(limit, 10) || 10, 1), 100),
                codpais, codprovi,
                codclien,
                codrepres,
            });

            res.status(200).json(results);
        } catch (error) {
            console.error('Error searching clients:', error);
            res.status(500).json({ error: 'Error searching clients' });
        }
    }

    async getByCodclien(req, res) {
        try {
            const { codclien } = req.params;
            if (!await ensureClientAccess(req, res, codclien, { clientConsultation: true })) return;
            const cliente = await ClienteModel.getByCodclien({ codclien });

            if (cliente) {
                res.json(cliente);
            } else {
                res.status(404).json({ message: 'Client not found' });
            }
        } catch (error) {
            console.error('Error en getByCodclien:', error);
            res.status(500).json({ error: 'Internal server error' });
        }
    }

    async create(req, res) {
        try {
            const validationResult = validateCliente(req.body);

            if (!validationResult.success) {
                return res.status(400).json({ error: validationResult.error.errors });
            }

            const data = validationResult.data;
            const access = normalizeUserClientAccess(req.user);
            if (access.codclien || (access.codrepres && !access.codrepres.includes(String(data.codrepre || '').trim()))) {
                return res.status(403).json({ message: 'No puedes dar de alta clientes fuera de tu cartera.' });
            }
            const newCliente = await ClienteModel.create({ input: data });
            res.status(201).json(newCliente);
        } catch (error) {
            res.status(400).json({ error: error.message });
        }
    }

    async update(req, res) {
        try {
            const { codclien } = req.params;
            if (!await ensureClientAccess(req, res, codclien)) return;
            const validationResult = validatePartialCliente(req.body);

            if (!validationResult.success) {
                return res.status(400).json({ error: validationResult.error.errors });
            }

            const data = validationResult.data;
            if (!Object.keys(data).length) {
                return res.status(400).json({ message: 'No se han proporcionado campos editables.' });
            }
            if ('codclien' in data) {
                return res.status(400).json({ message: 'No se permite modificar el código del cliente.' });
            }
            const canReassign = ['admin', 'administracion'].includes(String(req.user?.role || '').toLowerCase());
            if ('codrepre' in data && !canReassign) {
                return res.status(403).json({ message: 'Solo administración puede cambiar el representante del cliente.' });
            }
            const updatedCliente = await ClienteModel.update({ codclien, input: data, allowRepresentativeChange: canReassign });

            if (updatedCliente) {
                res.json(updatedCliente);
            } else {
                res.status(404).json({ message: 'Client not found' });
            }
        } catch (error) {
            res.status(400).json({ error: error.message });
        }
    }

    async delete(req, res) {
        try {
            const { codclien } = req.params;
            if (!['admin', 'administracion'].includes(String(req.user?.role || '').toLowerCase())) {
                return res.status(403).json({ message: 'Solo administración puede eliminar clientes.' });
            }
            if (!await ensureClientAccess(req, res, codclien)) return;
            const result = await ClienteModel.delete({ codclien });

            if (result) {
                res.json({ message: 'Client deleted' });
            } else {
                res.status(404).json({ message: 'Client not found' });
            }
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    }

    async getByProvince(req, res) {
        try {
            const { codprovi } = req.params;
            const { codclien, codrepres } = resolveClientDirectoryAccess(req.user, req.query.cartera, { clientConsultation: true });
            const clients = await ClienteModel.getByProvince({ codprovi, codclien, codrepres });
            res.json(clients);
        } catch (error) {
            res.status(500).json({ error: error.message });
        }
    }

    async getClientsWithBilling(req, res) {
        try {
            const { page = 1, limit = 10, order = 'DESC', codpais, codprovi, query, status, cliente } = req.query;
            const safeLimit = Math.min(Math.max(Number.parseInt(limit, 10) || 10, 1), 100);
            const offset = (Math.max(Number.parseInt(page, 10) || 1, 1) - 1) * safeLimit;
            const { codclien, codrepres } = resolveClientDirectoryAccess(req.user, req.query.cartera, { clientConsultation: true });

            const filters = { codpais, codprovi, query, status, codclien, codrepres, cliente };
            const [clients, total] = await Promise.all([
                ClienteModel.getClientsWithBilling({
                    ...filters, limit: safeLimit, offset, order,
                    canViewHInvoices: canViewClientHInvoices(req.user, { clientConsultation: true }),
                }),
                ClienteModel.getCount(filters),
            ]);

            res.json({ clients, total });
        } catch (error) {
            console.error('Error fetching clients with billing:', error.message);
            res.status(500).json({ error: error.message });
        }
    }

    async getResumenPorPais(req, res) {
        try {
            const ejercicio = req.query.anio || '2025';
            const resumen = await ClienteModel.getResumenPorPais(ejercicio);
            res.json(resumen);
        } catch (error) {
            console.error('Error en ClienteController.getResumenPorPais:', error);
            res.status(500).json({ error: 'Error interno del servidor' });
        }
    }

    async getResumenPorProvincias(req, res) {
        try {
            const { anio } = req.query;

            if (!anio || isNaN(parseInt(anio, 10))) {
                return res.status(400).json({
                    error: "El parámetro 'anio' es obligatorio y debe ser un número.",
                });
            }

            const resumen = await ClienteModel.getResumenPorProvincias(parseInt(anio, 10));
            res.json(resumen);
        } catch (err) {
            console.error('Error en getResumenPorProvincias:', err);
            res.status(500).json({ error: 'Error al obtener el resumen por provincia' });
        }
    }
}