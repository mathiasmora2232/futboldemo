# 🎮 DATAPACK INTEGRATION GUIDE

## 📊 Resumen del Datapack

```
✅ 4,110+ Clubes
✅ 319 Competiciones  
✅ 61,193 Jugadores
✅ ~3,977 Logos de Clubes (WEBP)
✅ ~319 Logos de Competiciones (WEBP)
✅ Adboards por competición/país/continente
```

## 🏗️ Estructura de Archivos

```
futboldemo/
├── src/
│   ├── modules/
│   │   └── datapack.js           # 🔧 Gestor central de datapack
│   ├── api/
│   │   └── datapack-api.js       # 🌐 Endpoints REST
│   └── services/
│       └── datapack-service.js   # 🔌 Cliente frontend
│
└── datapack all competitions logos/
    ├── clubs.csv                 # 4,110 clubes
    ├── competitions.csv          # 319 competiciones
    ├── players.csv               # 61,193 jugadores
    ├── club_logos/               # Logos webp por ID
    ├── competition_logos/        # Logos webp por ID
    └── adboards/
        ├── competition-*/        # Adboards por competición
        └── country-*/            # Adboards por país
```

---

## 🚀 INTEGRACIÓN EN BACKEND

### 1️⃣ Configurar Express con API

En tu archivo principal (`server.js` o `app.js`):

```javascript
const express = require('express');
const { initDatapackAPI } = require('./src/api/datapack-api');

const app = express();

// Tu configuración de express...
app.use(express.static('public'));

// ✅ INICIALIZAR DATAPACK API
initDatapackAPI(app).catch(error => {
  console.error('Error inicializando datapack:', error);
  process.exit(1);
});

app.listen(3000, () => {
  console.log('🎮 Servidor corriendo en http://localhost:3000');
});
```

### 2️⃣ Usar Datapack en Backend

```javascript
const { datapackManager } = require('./src/api/datapack-api');

// Después de inicializar...
app.get('/mi-ruta', async (req, res) => {
  // Obtener club específico
  const club = datapackManager.getClub(14);
  
  // Buscar jugadores
  const players = datapackManager.searchPlayers('Ronaldo');
  
  // Obtener competición
  const comp = datapackManager.getCompetition(830);
  
  res.json({ club, players, comp });
});
```

---

## 🎨 INTEGRACIÓN EN FRONTEND

### 1️⃣ Script en HTML

```html
<script src="/src/services/datapack-service.js"></script>

<script>
  // Acceso global: datapackService
  async function loadClubs() {
    const stats = await datapackService.getStats();
    console.log(`${stats.clubs} clubes disponibles`);
  }
</script>
```

### 2️⃣ Vue 3 (si usas Vue)

```vue
<template>
  <div class="datapack-browser">
    <!-- Estadísticas -->
    <div class="stats">
      <h2>📊 Estadísticas</h2>
      <p>🏟️ Clubes: {{ stats.clubs }}</p>
      <p>🏆 Competiciones: {{ stats.competitions }}</p>
      <p>👥 Jugadores: {{ stats.players }}</p>
    </div>

    <!-- Búsqueda de Clubes -->
    <div class="search">
      <input 
        v-model="clubQuery" 
        @input="searchClubs" 
        placeholder="Buscar club..."
        type="text"
      >
      <div class="results">
        <div v-for="club in searchResults" :key="club.id" class="club-item">
          <img v-if="club.logoExists" :src="datapackService.getClubLogoUrl(club.id)" />
          <span>{{ club.name }}</span>
        </div>
      </div>
    </div>

    <!-- Competiciones -->
    <div class="competitions">
      <h3>🏆 Competiciones</h3>
      <select v-model="selectedCompId" @change="loadCompetition">
        <option value="">Selecciona una competición</option>
        <option v-for="comp in competitions" :key="comp.id" :value="comp.id">
          {{ comp.name }}
        </option>
      </select>
      
      <div v-if="selectedComp" class="comp-detail">
        <img v-if="selectedComp.logoExists" 
             :src="datapackService.getCompetitionLogoUrl(selectedComp.id)" />
        <h4>{{ selectedComp.name }}</h4>
        <p v-if="selectedComp.adboards.length > 0">
          ✅ Tiene {{ selectedComp.adboards.length }} adboards
        </p>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted } from 'vue';
import datapackService from '../services/datapack-service.js';

const stats = ref({});
const clubQuery = ref('');
const searchResults = ref([]);
const competitions = ref([]);
const selectedCompId = ref('');
const selectedComp = ref(null);

onMounted(async () => {
  // Cargar estadísticas
  stats.value = await datapackService.getStats();
  
  // Cargar competiciones
  const compsData = await datapackService.getCompetitions();
  competitions.value = compsData.competitions;
});

const searchClubs = async () => {
  if (clubQuery.value.length > 2) {
    searchResults.value = await datapackService.searchClubs(clubQuery.value);
  }
};

const loadCompetition = async () => {
  if (selectedCompId.value) {
    selectedComp.value = await datapackService.getCompetition(selectedCompId.value);
  }
};
</script>

<style scoped>
.datapack-browser {
  max-width: 900px;
  margin: 0 auto;
  padding: 20px;
}

.stats {
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  color: white;
  padding: 20px;
  border-radius: 10px;
  margin-bottom: 20px;
}

.search {
  margin-bottom: 30px;
}

.search input {
  width: 100%;
  padding: 12px;
  border: 2px solid #ddd;
  border-radius: 5px;
  font-size: 16px;
}

.results {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: 15px;
  margin-top: 20px;
}

.club-item {
  background: white;
  border: 1px solid #eee;
  padding: 15px;
  border-radius: 8px;
  text-align: center;
  transition: all 0.3s;
  cursor: pointer;
}

.club-item img {
  width: 120px;
  height: 120px;
  object-fit: contain;
  margin-bottom: 10px;
}

.club-item:hover {
  transform: translateY(-5px);
  box-shadow: 0 5px 20px rgba(0,0,0,0.1);
}

.competitions select {
  width: 100%;
  padding: 10px;
  border: 2px solid #ddd;
  border-radius: 5px;
}

.comp-detail {
  background: #f9f9f9;
  padding: 20px;
  border-radius: 8px;
  margin-top: 20px;
}

.comp-detail img {
  width: 200px;
  height: 200px;
  object-fit: contain;
  margin-bottom: 15px;
}
</style>
```

---

## 🔌 ENDPOINTS API

### Estadísticas
```
GET /api/datapack/stats
```
Respuesta:
```json
{
  "clubs": 4110,
  "clubsWithLogo": 3977,
  "competitions": 319,
  "competitionsWithLogo": 319,
  "players": 61193,
  "coverage": {
    "clubs": "96.8%",
    "competitions": "100.0%"
  }
}
```

### Buscar Clubes
```
GET /api/datapack/clubs/search?q=barcelona
```

### Obtener Club
```
GET /api/datapack/clubs/14
```

### Listar Competiciones
```
GET /api/datapack/competitions
```

### Buscar Jugadores
```
GET /api/datapack/players/search?q=messi
```

### Exportar Todo
```
GET /api/datapack/export
```

---

## 📁 ARCHIVOS ESTÁTICOS

Los logos se sirven automáticamente:

```
/datapack/club_logos/{clubId}.webp
/datapack/competition_logos/{compId}.webp
/datapack/adboards/competition-{code}/{archivo}.webp
/datapack/adboards/country-{code}/{archivo}.webp
```

**Ejemplo:**
```html
<img src="/datapack/club_logos/14.webp" alt="Club">
<img src="/datapack/competition_logos/830.webp" alt="Liga">
```

---

## ⚡ OPTIMIZACIONES

### Caché en Frontend
```javascript
// El servicio cachea automáticamente
// Limpiar si necesitas datos frescos:
datapackService.clearCache();
```

### Caché en Backend
```javascript
// datapack.js mantiene todo en memoria (una sola vez)
// Acceso O(1) a cualquier dato
const club = datapackManager.getClub(14); // Instáneo
```

---

## 🎯 CASOS DE USO

### 1. Selector de Club en Juego
```javascript
// Buscar mientras escribe el usuario
const clubs = await datapackService.searchClubs(userInput);
```

### 2. Cargar Datos de Competición
```javascript
const comp = await datapackService.getCompetition(competitionId);
console.log(comp.logo);       // URL del logo
console.log(comp.adboards);   // Array de adboards
```

### 3. Validar Club Existe
```javascript
const club = await datapackService.getClub(clubId);
if (club) {
  // Club válido
}
```

### 4. Mostrar Equipo Completo
```javascript
const club = datapackManager.getClub(clubId);
const players = club.playerIds.map(id => datapackManager.getPlayer(id));
```

---

## ✅ CHECKLIST INTEGRACIÓN

- [ ] Copiar `datapack.js` a `src/modules/`
- [ ] Copiar `datapack-api.js` a `src/api/`
- [ ] Copiar `datapack-service.js` a `src/services/`
- [ ] Llamar `initDatapackAPI(app)` en servidor principal
- [ ] Servir archivos estáticos con `/datapack` route
- [ ] Importar `datapackService` en frontend
- [ ] Probar endpoints con Postman o cliente HTTP
- [ ] Crear UI para mostrar datos

---

## 🐛 TROUBLESHOOTING

### Error: "csv-parse not found"
```bash
npm install csv-parse
```

### Logos no aparecen
- Verificar que `/datapack/club_logos/{id}.webp` existe
- Revisar ruta en `DATAPACK_PATH`
- Comprobar permisos de lectura

### Datapack lento
- Datos se cargan en memoria (primera carga: ~5-10 segundos)
- Búsquedas posteriores: instantáneas
- Considerar lazy loading si muy lento

---

## 📞 STATS

```
Base de datos:
├─ 4,110 clubes (96.8% con logo)
├─ 319 competiciones (100% con logo)
├─ 61,193 jugadores
└─ Cobertura global: 212 países

Tamaño:
├─ CSVs: ~20 MB
├─ Logos clubes: ~500 MB
├─ Logos competiciones: ~30 MB
└─ Total: ~550 MB (optimizado webp)
```

¡Listo! 🎉 Tu juego puede acceder a toda la data profesional de fútbol.
