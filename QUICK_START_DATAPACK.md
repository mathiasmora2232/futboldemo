# ⚡ QUICK START - INTEGRACIÓN DATAPACK

## 🎯 En 5 minutos

### 1️⃣ Instalar dependencias
```bash
npm install express csv-parse
```

### 2️⃣ Iniciar servidor
```bash
npm start
```

Verás:
```
==================================================
🎮 GLOBAL FOOTBALL MANAGER - SERVIDOR
==================================================

📍 URL: http://localhost:3000
📍 Local: http://localhost:3000

🛑 Presiona Ctrl+C para detener
```

### 3️⃣ Probar API

**En terminal (PowerShell/Git Bash):**
```bash
# Obtener estadísticas
curl http://localhost:3000/api/datapack/stats

# Buscar club
curl "http://localhost:3000/api/datapack/clubs/search?q=barcelona"

# Ver todas las competiciones
curl http://localhost:3000/api/datapack/competitions
```

**O en navegador:**
```
http://localhost:3000                               # Tu juego
http://localhost:3000/api/datapack/stats           # API
http://localhost:3000/health                        # Health check
```

---

## 📊 Ejemplo de Respuesta API

```bash
$ curl http://localhost:3000/api/datapack/stats
```

```json
{
  "clubs": 4110,
  "clubsWithLogo": 3977,
  "competitions": 319,
  "competitionsWithLogo": 319,
  "players": 61193,
  "datapackPath": "c:\\...\\datapack all competitions logos",
  "coverage": {
    "clubs": "96.8%",
    "competitions": "100.0%"
  }
}
```

---

## 📁 Archivos Creados

```
✅ src/modules/datapack.js          (Controlador datos)
✅ src/api/datapack-api.js          (Endpoints REST)
✅ src/services/datapack-service.js (Cliente frontend)
✅ server.js                          (Servidor Node.js)
✅ docs/DATAPACK_INTEGRATION.md      (Documentación completa)
```

---

## 🔌 Usar en Frontend

### HTML + Vanilla JS
```html
<script src="/src/services/datapack-service.js"></script>

<script>
  // Buscar club mientras escribes
  document.getElementById('search').addEventListener('input', async (e) => {
    const results = await datapackService.searchClubs(e.target.value);
    console.log(results);
  });

  // Mostrar logo
  img.src = datapackService.getClubLogoUrl(14);
</script>
```

### Vue 3
```vue
<script setup>
import datapackService from '../services/datapack-service.js';

const stats = await datapackService.getStats();
const clubs = await datapackService.searchClubs('barcelona');
</script>
```

### React
```jsx
import datapackService from '../services/datapack-service.js';

export function ClubSelector() {
  const [results, setResults] = useState([]);
  
  const handleSearch = async (query) => {
    const data = await datapackService.searchClubs(query);
    setResults(data);
  };
  
  return (
    <div>
      {results.map(club => (
        <img key={club.id} src={datapackService.getClubLogoUrl(club.id)} />
      ))}
    </div>
  );
}
```

---

## ✅ Verificar Integración

Abre en navegador:
```
✅ http://localhost:3000                    (Juego carga)
✅ http://localhost:3000/api/datapack/stats (API responde)
✅ /datapack/club_logos/14.webp             (Logos cargan)
```

---

## 🎉 ¿Listo!

Tu juego ahora tiene acceso a:
- **4,110 clubes** con logos
- **319 competiciones** con logos  
- **61,193 jugadores**
- **Búsquedas rápidas** O(1)
- **API REST** completa

¡A jugar! ⚽🎮
