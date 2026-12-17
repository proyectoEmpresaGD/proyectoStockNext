-- Ejecutar sobre PostgreSQL Stock+, después de ferias_001.sql y ferias_002.
-- Conserva los registros existentes; la edición histórica se infiere del año
-- de registro en Madrid. Los registros de prueba identificables se excluyen.
BEGIN;
ALTER TABLE ferias_solicitudes ADD COLUMN IF NOT EXISTS origen TEXT NOT NULL DEFAULT 'FERIA';
ALTER TABLE ferias_solicitudes ADD COLUMN IF NOT EXISTS feria_edicion INTEGER;
ALTER TABLE ferias_solicitudes ADD COLUMN IF NOT EXISTS modo_prueba BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE ferias_solicitudes ADD COLUMN IF NOT EXISTS registrado_erp_por TEXT;
ALTER TABLE ferias_solicitudes ADD COLUMN IF NOT EXISTS privacidad_confirmada BOOLEAN;
ALTER TABLE ferias_solicitudes ADD COLUMN IF NOT EXISTS payload_hash TEXT;
ALTER TABLE ferias_correos ADD COLUMN IF NOT EXISTS inicio_envio_at TIMESTAMPTZ;
UPDATE ferias_solicitudes
SET feria_edicion=EXTRACT(YEAR FROM created_at AT TIME ZONE 'Europe/Madrid')::integer
WHERE origen='FERIA' AND feria_edicion IS NULL;
UPDATE ferias_solicitudes f SET modo_prueba=TRUE
WHERE EXISTS (SELECT 1 FROM ferias_correos c WHERE c.solicitud_id=f.id AND c.message_id LIKE '<feria-test-%');
ALTER TABLE ferias_solicitudes DROP CONSTRAINT IF EXISTS ferias_solicitudes_origen_check;
ALTER TABLE ferias_solicitudes ADD CONSTRAINT ferias_solicitudes_origen_check CHECK (
  (origen='FERIA' AND BTRIM(feria)<>'' AND feria_edicion IS NOT NULL AND feria_edicion BETWEEN 1900 AND 2200)
  OR (origen='DIRECTO' AND tipo='PEDIDO' AND feria='' AND feria_edicion IS NULL)
);
ALTER TABLE ferias_correos DROP CONSTRAINT IF EXISTS ferias_correos_estado_check;
ALTER TABLE ferias_correos ADD CONSTRAINT ferias_correos_estado_check CHECK (estado IN ('PENDIENTE','ENVIANDO','ENVIADO','REVISAR','CANCELADO'));
CREATE INDEX IF NOT EXISTS ferias_solicitudes_edicion_idx
  ON ferias_solicitudes (origen, modo_prueba, (LOWER(BTRIM(feria))), feria_edicion, created_at DESC);
CREATE TABLE IF NOT EXISTS ferias_borradores (
  usuario_id TEXT NOT NULL,
  request_key UUID NOT NULL,
  datos JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (usuario_id,request_key)
);
CREATE INDEX IF NOT EXISTS ferias_borradores_usuario_idx ON ferias_borradores(usuario_id,updated_at DESC);
COMMIT;
