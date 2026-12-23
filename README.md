# Detector de TikTok

Este proyecto solo recibe eventos del live y los envía a la API de lógica. La aplicación visual sigue siendo independiente.

## Inicio

1. Detén cualquier instancia anterior del detector antes de iniciar la nueva arquitectura.
2. En la carpeta hermana `gift-logic-api`, ejecuta `pnpm install` y `pnpm start`.
3. En esta carpeta, configura `TOKTIK_API_KEY` con una clave de Toktik con permiso `live:stream` y ejecuta `pnpm start`. La API visual debe estar disponible en `EVENT_API_URL`.
4. Comprueba `http://127.0.0.1:8790/status` (con el token si se configuró).

El detector usa el `.env.example` y el `.env` de esta carpeta. La API de lógica tiene su propia configuración en `gift-logic-api/.env`; la base de datos se resuelve desde esta carpeta.
La carpeta `gift-logic-api` es independiente y no está incluida en el control de versiones de este repositorio.

El detector usa el servicio Toktik, sin otra aplicación local. Confirma la conexión cuando Toktik indica que el directo está activo. Si falla la conexión, termina sin reintentar; vuelve a ejecutarlo manualmente.

## Comunicación y recuperación

| Ajuste | Uso |
| --- | --- |
| `LOGIC_API_URL` | Dirección de la API de lógica; por defecto `http://127.0.0.1:8790`. |
| `LOGIC_API_PORT` | Puerto de la API; por defecto `8790`. |
| `LOGIC_API_TOKEN` | Token compartido opcional; se envía como Bearer. La API solo escucha en localhost. |
| `DETECTOR_OUTBOX_PATH` | Cola persistente del detector; por defecto `gift-detector-outbox.sqlite`. |

El detector guarda y reintenta los eventos en orden hasta que la API confirme su recepción. La API guarda los eventos antes de confirmarlos y recupera los pendientes al reiniciar. Los regalos y comentarios con ID de TikTok se deduplican para créditos y votos; si TikTok no proporciona ID, solo se puede deduplicar el reintento de la misma entrega.

El detector normaliza los nuevos seguimientos desde los eventos sociales de TikTok y los reenvía junto con los regalos. Configura `APP_MODE=competition_bombs` en la API de lógica para reenviarlos al motor visual; los eventos sociales de compartir no se clasifican como nuevos seguidores.

La API visual no ofrece confirmación idempotente: si una aplicación se interrumpe justo después de enviar una animación o voto, no se puede garantizar que la salida visual no se repita o pierda. Los fallos al enviar animaciones y notificaciones se registran; no se reintentan automáticamente.

## Pruebas

Ejecuta `pnpm test` en cada proyecto por separado.
