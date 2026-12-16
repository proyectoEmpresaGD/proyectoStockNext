import { useLanguage } from '../i18n/LanguageContext.jsx';
import { formatUserNumber } from '../i18n/locale.js';
import { usePortugueseLabel } from '../i18n/LanguageContext.jsx';
import LocalizedElement from '../i18n/LocalizedElement.jsx';
import TranslatedText from '../i18n/TranslatedText.jsx';
import { useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, ShoppingCart, UploadCloud } from 'lucide-react';
import PageShell from '../common/PageShell.jsx';
import PageHeader from '../common/PageHeader.jsx';
import { uploadIntrastatExcel } from '../services/intrastatClient.js';
import { useAuthContext } from '../Auth/AuthContext.jsx';
import { INTRASTAT_ACCEPT, validateIntrastatFile } from '../../shared/intrastatFileValidation.js';

function Intrastat() {
    const ptLabel = usePortugueseLabel();
    const { language } = useLanguage();
    const formatAmount = value => language === "pt" ? formatUserNumber(Number(value || 0), { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : Number(value || 0).toFixed(2);
    const { token } = useAuthContext();
    const [file, setFile] = useState(null);
    const [errores, setErrores] = useState([]);
    const [facturasIva, setFacturasIva] = useState([]);
    const [incidenciasAlbaranes, setIncidenciasAlbaranes] = useState([]);
    const [loading, setLoading] = useState(false);
    const [tipo, setTipo] = useState('ventas');
    const [mesIntrastat, setMesIntrastat] = useState('');
    const [errorGeneracion, setErrorGeneracion] = useState('');
    const [descargaCorrecta, setDescargaCorrecta] = useState('');
    const [analisisCompletado, setAnalisisCompletado] = useState(false);
    const generandoRef = useRef(false);

    /*
     * Contrato funcional conservado desde la versión anterior a la
     * modernización estética. No modificar este flujo sin revisar primero
     * el proceso sensible de generación de Intrastat.
     */
    const limpiarResultado = () => {
        setErrores([]);
        setFacturasIva([]);
        setIncidenciasAlbaranes([]);
        setErrorGeneracion('');
        setDescargaCorrecta('');
        setAnalisisCompletado(false);
    };

    const cambiarArchivo = (event) => {
        const seleccionado = event.target.files?.[0] || null;
        limpiarResultado();
        const validacion = validateIntrastatFile(seleccionado);
        if (!validacion.valid && seleccionado) {
            setErrorGeneracion(validacion.message);
            setFile(null);
            event.target.value = '';
            return;
        }
        setFile(seleccionado);
    };

    const handleGenerar = async () => {
        if (generandoRef.current) return;
        const validacion = validateIntrastatFile(file);
        if (!validacion.valid) {
            setErrorGeneracion(validacion.message);
            return;
        }

        generandoRef.current = true;
        setLoading(true);
        limpiarResultado();

        try {
            const result = await uploadIntrastatExcel(file, tipo, mesIntrastat, token);
            if (typeof result?.fileBase64 !== 'string' || !result.fileBase64) {
                throw new Error('El servidor no ha devuelto el Excel generado. No se ha descargado ningún archivo.');
            }

            const byteCharacters = atob(result.fileBase64);
            const byteNumbers = new Uint8Array(byteCharacters.length);
            for (let i = 0; i < byteCharacters.length; i += 1) {
                byteNumbers[i] = byteCharacters.charCodeAt(i);
            }

            // El .xlsx descargado debe ser un libro ZIP de Excel, no un error convertido a fichero.
            if (byteNumbers.length < 4 || byteNumbers[0] !== 0x50 || byteNumbers[1] !== 0x4b) {
                throw new Error('El servidor ha devuelto un archivo con un formato incorrecto. No se ha descargado.');
            }

            const blob = new Blob([byteNumbers], {
                type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            });
            const url = window.URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = result.fileName || 'intrastat.xlsx';
            document.body.appendChild(link);
            try {
                link.click();
            } finally {
                link.remove();
                // En algunos navegadores revocar de inmediato impide que empiece la descarga.
                window.setTimeout(() => window.URL.revokeObjectURL(url), 30_000);
            }

            setFacturasIva(result.facturasIvaIncorrecto || []);
            setErrores(result.errores || []);
            setAnalisisCompletado(true);
            setIncidenciasAlbaranes(result.incidenciasAlbaranes || []);
            setDescargaCorrecta(`Archivo ${link.download} preparado. Comprueba la carpeta de descargas.`);
        } catch (error) {
            console.error('Error generando Intrastat:', error);
            setErrorGeneracion(error?.message || 'No se ha podido generar el Intrastat.');
        } finally {
            setLoading(false);
            generandoRef.current = false;
        }
    };

    return (
        <PageShell maxWidth="max-w-6xl" className="cjm-phase5d-intrastat">
            <LocalizedElement><PageHeader
                eyebrow="Administración · Comercio exterior"
                title="Generador Intrastat"
                description="Sube el Excel de albaranes de Ventas o Compras, selecciona el mes y descarga el Intrastat por factura."
                icon={FileSpreadsheet}
            /></LocalizedElement>

            <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_300px]">
                <section className="cjm-card rounded-3xl p-4 sm:p-6" aria-busy={loading}>
                    <LocalizedElement><div className="cjm-segmented grid w-full grid-cols-2" role="group" aria-label="Tipo de declaración">
                        <button
                            type="button"
                            aria-pressed={tipo === 'ventas'}
                            onClick={() => { setTipo('ventas'); limpiarResultado(); }}
                        >{"" + ptLabel("Ventas") + " "}</button>

                        <button
                            type="button"
                            aria-pressed={tipo === 'compras'}
                            onClick={() => { setTipo('compras'); limpiarResultado(); }}
                        >
                            Compras
                        </button>
                    </div></LocalizedElement>

                    <div className="mt-5 grid gap-5 sm:grid-cols-2">
                        <label className="min-w-0">
                            <span className="cjm-control-label"><TranslatedText>Mes Intrastat</TranslatedText></span>
                            <span className="flex min-w-0 rounded-xl border border-[var(--cjm-border)] bg-[var(--cjm-surface-muted)] px-3 py-2.5">
                                <input
                                    type="month"
                                    value={mesIntrastat}
                                    onChange={(event) => { setMesIntrastat(event.target.value); limpiarResultado(); }}
                                    className="block w-full min-w-0 border-0 bg-transparent p-0 text-base outline-none"
                                />
                            </span>
                        </label>

                        <label className="min-w-0">
                            <span className="cjm-control-label"><TranslatedText>Archivo del ERP</TranslatedText></span>
                            <span className="flex min-h-11 min-w-0 items-center gap-3 rounded-xl border border-dashed border-[var(--cjm-border-strong)] bg-[var(--cjm-surface-muted)] px-3 py-2.5">
                                <UploadCloud className="h-4 w-4 shrink-0 text-[var(--cjm-primary)]" aria-hidden="true" />
                                <input
                                    type="file"
                                    accept={INTRASTAT_ACCEPT}
                                    onChange={cambiarArchivo}
                                    className="block min-w-0 flex-1 text-sm app-text file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--cjm-primary-soft)] file:px-3 file:py-2 file:font-semibold file:text-[var(--cjm-primary-deep)]"
                                />
                            </span>
                            {file && (
                                <span className="cjm-muted mt-1.5 block truncate text-xs">
                                    <TranslatedText>Archivo seleccionado:</TranslatedText> <strong className="app-text">{file.name}</strong>
                                </span>
                            )}
                            <span className="cjm-muted mt-1.5 block text-xs">{"" + ptLabel("Sube directamente el Excel de albaranes que genera el ERP. Tamaño máximo de 12 MB.") + ""}</span>
                        </label>
                    </div>

                    {errorGeneracion && (
                        <div role="alert" className="mt-5 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
                            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                            <div><strong>{"" + ptLabel("No se ha generado el archivo.") + ""}</strong><p className="mt-1">{ptLabel(errorGeneracion)}</p></div>
                        </div>
                    )}
                    {descargaCorrecta && (
                        <div role="status" className="mt-5 flex items-start gap-3 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">
                            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                            <p>{ptLabel(descargaCorrecta)}</p>
                        </div>
                    )}

                    <div className="mt-6 flex justify-end">
                        <button
                            type="button"
                            onClick={handleGenerar}
                            disabled={!file || loading}
                            className="cjm-primary-button w-full sm:w-auto"
                        >
                            {loading ? (
                                <span className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" aria-hidden="true" />
                            ) : (
                                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                            )}
                            {loading ? ptLabel("Generando...") : ptLabel(tipo === "ventas" ? "Generar Intrastat ventas" : "Generar Intrastat compras")}
                        </button>
                    </div>
                </section>

                <aside className="cjm-card cjm-dot-pattern rounded-3xl p-5">
                    <span className="cjm-icon-tile h-11 w-11 rounded-2xl">
                        <ShoppingCart className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <h2 className="mt-4 font-semibold app-text"><TranslatedText>Proceso protegido</TranslatedText></h2>
                    <p className="cjm-muted mt-3 text-sm leading-6">
                        <TranslatedText>Los albaranes se cruzan con sus facturas. Puedes consultar las incidencias de la importación después de generar el archivo.</TranslatedText>
                    </p>
                </aside>
            </div>

            {incidenciasAlbaranes.length > 0 && (
                <details className="cjm-card mt-6 rounded-3xl p-4 sm:p-6">
                    <summary className="cursor-pointer font-semibold app-text">{"" + ptLabel("Incidencias de albaranes (") + ""}{incidenciasAlbaranes.length})
                    </summary>
                    <div className="mt-4 max-h-96 overflow-auto">
                        <table className="w-full text-left text-sm app-text">
                            <thead>
                                <tr>
                                    <th scope="col" className="p-2">{"" + ptLabel("Fila") + ""}</th>
                                    <th scope="col" className="p-2">{"" + ptLabel("Albarán") + ""}</th>
                                    <th scope="col" className="p-2">{"" + ptLabel("Producto") + ""}</th>
                                    <th scope="col" className="p-2">{"" + ptLabel("Factura") + ""}</th>
                                    <th scope="col" className="p-2">{"" + ptLabel("Fecha contable") + ""}</th>
                                    <th scope="col" className="p-2">{"" + ptLabel("Importe facturado") + ""}</th>
                                    <th scope="col" className="p-2">{"" + ptLabel("Incidencia") + ""}</th>
                                </tr>
                            </thead>
                            <tbody>
                                {incidenciasAlbaranes.map(issue => (
                                    <tr key={issue.Fila} className="border-t border-[var(--cjm-border-strong)]">
                                        <td className="p-2">{issue.Fila}</td>
                                        <td className="p-2">{issue.Albarán}</td>
                                        <td className="p-2">{issue.Producto}</td>
                                        <td className="p-2">{issue.Factura}</td>
                                        <td className="p-2">{issue['Fecha contable']}</td>
                                        <td className="p-2">{issue['Importe facturado']}</td>
                                        <td className="min-w-52 whitespace-pre-line p-2">
                                            {[issue['Revisión de la importación']?.split(' / ').map((message) => ptLabel(message)).join(' / '), issue['Incidencias del ERP']].filter(Boolean).join('\n')}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </details>
            )}

            {analisisCompletado && (
                <section className="cjm-card mt-6 overflow-hidden rounded-3xl" aria-labelledby="iva-results-title">
                    <header className="flex items-start gap-3 border-b border-amber-200 bg-amber-50 px-4 py-4 sm:px-6">
                        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" aria-hidden="true" />
                        <div>
                            <h2 id="iva-results-title" className="font-semibold text-amber-900">
                                <TranslatedText>Facturas con IVA incorrecto</TranslatedText>
                            </h2>
                        </div>
                        <span className="ml-auto rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">
                            {facturasIva.length}
                        </span>
                    </header>

                    {facturasIva.length === 0 ? (
                        <div className="p-4 sm:p-6">
                            <div className="cjm-alert cjm-alert-success flex items-center gap-3">
                                <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
                                <TranslatedText>No hay facturas con IVA incorrecto.</TranslatedText>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="hidden sm:block">
                                <div className="cjm-table-scroller">
                                    <table className="cjm-table">
                                        <thead>
                                            <tr>
                                                <th><TranslatedText>Serie</TranslatedText></th>
                                                <th><TranslatedText>Factura</TranslatedText></th>
                                                <th><TranslatedText>IVA</TranslatedText></th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {facturasIva.map((f, i) => (
                                                <tr key={i}>
                                                    <td>{f.codserfacventa ?? f.codserfaccompra}</td>
                                                    <td>{f.nfacventa ?? f.nfaccompra}</td>
                                                    <td className="font-semibold text-red-600">{f.codigos_iva}</td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            </div>

                            <div className="space-y-3 p-4 sm:hidden">
                                {facturasIva.map((f, i) => (
                                    <article className="cjm-data-card" key={i}>
                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <p className="cjm-data-label"><TranslatedText>Serie</TranslatedText></p>
                                                <p className="mt-1 app-text">{f.codserfacventa ?? f.codserfaccompra}</p>
                                            </div>
                                            <div>
                                                <p className="cjm-data-label"><TranslatedText>Factura</TranslatedText></p>
                                                <p className="mt-1 app-text">{f.nfacventa ?? f.nfaccompra}</p>
                                            </div>
                                        </div>
                                        <div className="mt-3 border-t border-[var(--cjm-border)] pt-3">
                                            <p className="cjm-data-label"><TranslatedText>IVA</TranslatedText></p>
                                            <p className="mt-1 font-semibold text-red-600">{f.codigos_iva}</p>
                                        </div>
                                    </article>
                                ))}
                            </div>
                        </>
                    )}
                </section>
            )}

            {errores.length > 0 && (
                <section className="cjm-card mt-6 overflow-hidden rounded-3xl" aria-labelledby="difference-results-title">
                    <header className="flex items-start gap-3 border-b border-red-200 bg-red-50 px-4 py-4 sm:px-6">
                        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
                        <div>
                            <h2 id="difference-results-title" className="font-semibold text-red-900">
                                <TranslatedText>Facturas con descuadre</TranslatedText>
                            </h2>
                        </div>
                        <span className="ml-auto rounded-full bg-red-100 px-2.5 py-1 text-xs font-bold text-red-800">
                            {errores.length}
                        </span>
                    </header>

                    <div className="hidden sm:block">
                        <div className="cjm-table-scroller">
                            <table className="cjm-table">
                                <thead>
                                    <tr>
                                        <th><TranslatedText>Factura</TranslatedText></th>
                                        <th className="text-right"><TranslatedText>Total Excel</TranslatedText></th>
                                        <th className="text-right"><TranslatedText>Total BD</TranslatedText></th>
                                        <th className="text-right"><TranslatedText>Diferencia</TranslatedText></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {errores.map((error, i) => (
                                        <tr key={i}>
                                            <td>{error.factura}</td>
                                            <td className="text-right">{formatAmount(error.totalExcel)}</td>
                                            <td className="text-right">{formatAmount(error.totalBD)}</td>
                                            <td className="text-right font-semibold text-red-600">
                                                {formatAmount(error.diferencia)}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    <div className="space-y-3 p-4 sm:hidden">
                        {errores.map((error, i) => (
                            <article className="cjm-data-card" key={i}>
                                <p className="cjm-data-label"><TranslatedText>Factura</TranslatedText></p>
                                <p className="mt-1 font-semibold app-text">{error.factura}</p>
                                <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-[var(--cjm-border)] pt-3 text-sm">
                                    <div>
                                        <dt className="cjm-data-label"><TranslatedText>Total Excel</TranslatedText></dt>
                                        <dd className="mt-1 app-text">{formatAmount(error.totalExcel)}</dd>
                                    </div>
                                    <div>
                                        <dt className="cjm-data-label"><TranslatedText>Total BD</TranslatedText></dt>
                                        <dd className="mt-1 app-text">{formatAmount(error.totalBD)}</dd>
                                    </div>
                                </dl>
                                <div className="mt-3 border-t border-[var(--cjm-border)] pt-3">
                                    <p className="cjm-data-label"><TranslatedText>Diferencia</TranslatedText></p>
                                    <p className="mt-1 font-semibold text-red-600">
                                        {formatAmount(error.diferencia)}
                                    </p>
                                </div>
                            </article>
                        ))}
                    </div>
                </section>
            )}
        </PageShell>
    );
}

export default Intrastat;
