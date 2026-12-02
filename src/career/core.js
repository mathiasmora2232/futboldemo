/**
 * core.js — utilidades del modo carrera: RNG con semilla, nombres y generación de plantillas.
 * Funciona en el navegador (window.CareerCore) y en Node (module.exports) para pruebas.
 */
(function (root) {
  'use strict';

  // ───────────── RNG determinista ─────────────
  function hashString(str) {
    let h = 1779033703 ^ str.length;
    for (let i = 0; i < str.length; i++) {
      h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
      h = (h << 13) | (h >>> 19);
    }
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  }

  function makeRng(seed) {
    let a = typeof seed === 'string' ? hashString(seed) : seed >>> 0;
    const next = () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    next.int = (min, max) => Math.floor(next() * (max - min + 1)) + min;
    next.pick = arr => arr[Math.floor(next() * arr.length)];
    next.chance = p => next() < p;
    next.normal = (mean = 0, sd = 1) => {
      const u = 1 - next(), v = next();
      return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    };
    next.weighted = (items, weightFn) => {
      const ws = items.map(weightFn);
      const total = ws.reduce((s, w) => s + w, 0);
      let r = next() * total;
      for (let i = 0; i < items.length; i++) { r -= ws[i]; if (r <= 0) return items[i]; }
      return items[items.length - 1];
    };
    next.state = () => a;
    return next;
  }

  // ───────────── Nombres por nacionalidad ─────────────
  const NAMES = {
    ES: { flag: '🇪🇸', first: ['Pablo', 'Sergio', 'Álvaro', 'Iker', 'Javier', 'Adrián', 'Hugo', 'Marcos', 'Diego', 'Raúl', 'Carlos', 'Mario', 'Rubén', 'Óscar', 'Unai', 'Aitor', 'Dani', 'Jorge', 'Víctor', 'Nico', 'Gonzalo', 'Iván', 'Alejandro', 'Mikel', 'Fermín', 'Pedro', 'Gerard', 'Marc', 'Jon', 'Ander'],
      last: ['García', 'Fernández', 'López', 'Martínez', 'Sánchez', 'Pérez', 'Gómez', 'Martín', 'Jiménez', 'Ruiz', 'Hernández', 'Díaz', 'Moreno', 'Muñoz', 'Álvarez', 'Romero', 'Navarro', 'Torres', 'Domínguez', 'Gil', 'Vázquez', 'Serrano', 'Ramos', 'Blanco', 'Molina', 'Morales', 'Ortega', 'Delgado', 'Castro', 'Iglesias', 'Merino', 'Zubimendi', 'Oyarzabal', 'Etxeberria'] },
    EN: { flag: '\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}', first: ['James', 'Harry', 'Jack', 'Oliver', 'George', 'Charlie', 'Thomas', 'Jacob', 'Alfie', 'Reece', 'Mason', 'Kyle', 'Jordan', 'Ben', 'Luke', 'Callum', 'Conor', 'Declan', 'Jarrod', 'Marcus', 'Ollie', 'Lewis', 'Aaron', 'Dominic', 'Morgan', 'Tyler', 'Ethan', 'Max', 'Cole', 'Liam'],
      last: ['Smith', 'Jones', 'Taylor', 'Brown', 'Wilson', 'Evans', 'Walker', 'Wright', 'Robinson', 'Thompson', 'White', 'Hughes', 'Edwards', 'Green', 'Hall', 'Wood', 'Clarke', 'Harris', 'Lewis', 'Jackson', 'Cooper', 'Ward', 'Turner', 'Hill', 'Phillips', 'Campbell', 'Barnes', 'Palmer', 'Mitchell', 'Bennett', 'Stones', 'Rice'] },
    IT: { flag: '🇮🇹', first: ['Lorenzo', 'Federico', 'Alessandro', 'Matteo', 'Andrea', 'Marco', 'Nicolò', 'Davide', 'Giacomo', 'Gianluca', 'Riccardo', 'Simone', 'Francesco', 'Luca', 'Giovanni', 'Stefano', 'Daniele', 'Manuel', 'Mattia', 'Sandro', 'Pietro', 'Tommaso', 'Raoul', 'Destiny', 'Samuele'],
      last: ['Rossi', 'Russo', 'Ferrari', 'Esposito', 'Bianchi', 'Romano', 'Colombo', 'Ricci', 'Marino', 'Greco', 'Bruno', 'Gallo', 'Conti', 'De Luca', 'Mancini', 'Costa', 'Giordano', 'Rizzo', 'Lombardi', 'Moretti', 'Barella', 'Bastoni', 'Pellegrini', 'Locatelli', 'Scamacca', 'Frattesi', 'Dimarco', 'Udogie'] },
    FR: { flag: '🇫🇷', first: ['Antoine', 'Hugo', 'Lucas', 'Théo', 'Kylian', 'Ousmane', 'Jules', 'Aurélien', 'Eduardo', 'Mathys', 'Rayan', 'Warren', 'Bradley', 'Adrien', 'Moussa', 'Youssouf', 'Benjamin', 'Maxence', 'Enzo', 'Désiré', 'Mattéo', 'Wesley', 'Ibrahima', 'Loïs', 'Nathan'],
      last: ['Martin', 'Bernard', 'Dubois', 'Thomas', 'Robert', 'Richard', 'Petit', 'Durand', 'Leroy', 'Moreau', 'Simon', 'Laurent', 'Lefebvre', 'Michel', 'David', 'Bertrand', 'Roux', 'Vincent', 'Fournier', 'Girard', 'Diallo', 'Koné', 'Camara', 'Traoré', 'Mendy', 'Kanté', 'Fofana', 'Cissé', 'Doué'] },
    DE: { flag: '🇩🇪', first: ['Leon', 'Jonas', 'Florian', 'Kai', 'Jamal', 'Joshua', 'Niklas', 'Maximilian', 'Felix', 'Tim', 'Julian', 'Lukas', 'Marc', 'Robin', 'Nico', 'Benjamin', 'David', 'Pascal', 'Aleksandar', 'Angelo', 'Chris', 'Deniz', 'Kevin', 'Yann', 'Malick'],
      last: ['Müller', 'Schmidt', 'Schneider', 'Fischer', 'Weber', 'Meyer', 'Wagner', 'Becker', 'Schulz', 'Hoffmann', 'Koch', 'Richter', 'Klein', 'Wolf', 'Neuhaus', 'Schröder', 'Brandt', 'Kimmich', 'Goretzka', 'Havertz', 'Raum', 'Tah', 'Schlotterbeck', 'Füllkrug', 'Wirtz', 'Musiala', 'Mittelstädt', 'Undav'] },
    PT: { flag: '🇵🇹', first: ['João', 'Rúben', 'Diogo', 'Bernardo', 'Gonçalo', 'Rafael', 'Nuno', 'Vitinha', 'Pedro', 'Francisco', 'Tiago', 'André', 'Ricardo', 'Bruno', 'Otávio', 'Fábio', 'Renato', 'Samuel', 'Tomás', 'Hugo'],
      last: ['Silva', 'Santos', 'Ferreira', 'Pereira', 'Oliveira', 'Costa', 'Rodrigues', 'Martins', 'Sousa', 'Fernandes', 'Gonçalves', 'Gomes', 'Lopes', 'Marques', 'Almeida', 'Ribeiro', 'Pinto', 'Carvalho', 'Teixeira', 'Neves', 'Cancelo', 'Leão', 'Inácio', 'Dalot'] },
    BR: { flag: '🇧🇷', first: ['Gabriel', 'Lucas', 'Matheus', 'Vinícius', 'Rodrygo', 'Bruno', 'Thiago', 'Raphael', 'Éder', 'Casemiro', 'Endrick', 'Igor', 'Danilo', 'Gerson', 'Pedro', 'Everton', 'Douglas', 'Wesley', 'Luiz', 'Arthur', 'Savinho', 'Estêvão', 'Murilo', 'André', 'Kaio'],
      last: ['Silva', 'Santos', 'Oliveira', 'Souza', 'Lima', 'Pereira', 'Costa', 'Ribeiro', 'Almeida', 'Carvalho', 'Gomes', 'Martins', 'Araújo', 'Barbosa', 'Rocha', 'Dias', 'Nascimento', 'Moura', 'Cardoso', 'Teixeira', 'Paquetá', 'Martinelli', 'Magalhães', 'Guimarães'] },
    NL: { flag: '🇳🇱', first: ['Daan', 'Sem', 'Lars', 'Jesse', 'Thijs', 'Bram', 'Ruben', 'Stijn', 'Frenkie', 'Virgil', 'Cody', 'Xavi', 'Ryan', 'Jurriën', 'Micky', 'Teun', 'Joey', 'Mats', 'Wout', 'Jeremie', 'Quinten', 'Denzel', 'Tijjani', 'Brian', 'Justin'],
      last: ['de Jong', 'Jansen', 'de Vries', 'van den Berg', 'van Dijk', 'Bakker', 'Visser', 'Smit', 'Meijer', 'de Boer', 'Mulder', 'de Groot', 'Bos', 'Vos', 'Peters', 'Hendriks', 'van Leeuwen', 'Dekker', 'Timber', 'Gakpo', 'Simons', 'Koopmeiners', 'Reijnders', 'Weghorst', 'Malen', 'Frimpong'] },
    AR: { flag: '🇦🇷', first: ['Lautaro', 'Julián', 'Enzo', 'Alexis', 'Rodrigo', 'Nicolás', 'Leandro', 'Gonzalo', 'Franco', 'Facundo', 'Thiago', 'Valentín', 'Exequiel', 'Cristian', 'Nahuel', 'Lisandro', 'Germán', 'Marcos', 'Giovani', 'Agustín', 'Maximiliano', 'Ezequiel', 'Santiago', 'Tomás', 'Milton'],
      last: ['González', 'Rodríguez', 'Gómez', 'Fernández', 'López', 'Díaz', 'Martínez', 'Pérez', 'Romero', 'Sosa', 'Álvarez', 'Acuña', 'Benítez', 'Medina', 'Herrera', 'Suárez', 'Aguirre', 'Giménez', 'Molina', 'Paredes', 'Cabral', 'Palacios', 'Barco', 'Echeverri', 'Mastantuono', 'Lo Celso', 'Almada'] },
    MX: { flag: '🇲🇽', first: ['Santiago', 'Edson', 'Hirving', 'Raúl', 'Guillermo', 'Luis', 'César', 'Jesús', 'Orbelín', 'Henry', 'Alexis', 'Diego', 'Érick', 'Uriel', 'Roberto', 'Carlos', 'Julián', 'Johan', 'Israel', 'Obed', 'Kevin', 'Brian', 'Fernando', 'Marcel', 'Gilberto'],
      last: ['Hernández', 'García', 'Martínez', 'López', 'González', 'Rodríguez', 'Pérez', 'Sánchez', 'Ramírez', 'Torres', 'Flores', 'Rivera', 'Gómez', 'Díaz', 'Cruz', 'Morales', 'Reyes', 'Gutiérrez', 'Ortiz', 'Chávez', 'Álvarez', 'Lozano', 'Montes', 'Vega', 'Romo', 'Pineda', 'Huerta', 'Gimenez'] },
    EC: { flag: '🇪🇨', first: ['Moisés', 'Piero', 'Kendry', 'Pervis', 'Willian', 'Enner', 'Kevin', 'Jeremy', 'Gonzalo', 'Ángelo', 'Alan', 'Jhegson', 'Félix', 'John', 'Joao', 'Óscar', 'Jordy', 'Leonardo', 'Byron', 'Michael', 'Jackson', 'Anthony', 'Carlos', 'Kendry', 'Darwin'],
      last: ['Caicedo', 'Hincapié', 'Estupiñán', 'Valencia', 'Páez', 'Plata', 'Pacho', 'Sarmiento', 'Torres', 'Preciado', 'Franco', 'Mena', 'Arboleda', 'Minda', 'Cortez', 'Castillo', 'Ortiz', 'Quiñónez', 'Rodríguez', 'Angulo', 'Porozo', 'Yeboah', 'Alcívar', 'Cifuentes', 'Galíndez', 'Campana', 'Medina', 'Bustos'] },
    CO: { flag: '🇨🇴', first: ['Juan', 'James', 'Luis', 'Jhon', 'Duván', 'Yerry', 'Jefferson', 'Kevin', 'Andrés', 'Daniel', 'Cristian', 'Jhon Jáder', 'Richard', 'Wilmar', 'Davinson', 'Johan', 'Jorge', 'Mateus', 'Yáser', 'Camilo'], last: ['Rodríguez', 'Díaz', 'Mina', 'Cuadrado', 'Arias', 'Zapata', 'Muñoz', 'Lerma', 'Borja', 'Ospina', 'Cuesta', 'Sánchez', 'Mosquera', 'Asprilla', 'Valencia', 'Quintero', 'Durán', 'Carrascal', 'Uribe', 'Castaño', 'Palacios', 'Rentería'] },
    CL: { flag: '🇨🇱', first: ['Alexis', 'Arturo', 'Gary', 'Charles', 'Ben', 'Marcelino', 'Darío', 'Víctor', 'Diego', 'Felipe', 'Matías', 'Vicente', 'Lucas', 'Javier', 'Gabriel', 'Brayan', 'Rodrigo', 'Benjamín'], last: ['Sánchez', 'Vidal', 'Medel', 'Aránguiz', 'Brereton', 'Núñez', 'Osorio', 'Dávila', 'Valdés', 'Loyola', 'Pizarro', 'Suazo', 'Echeverría', 'Morales', 'Assadi', 'Cortés', 'Díaz', 'Fuentes', 'Gutiérrez'] },
    UY: { flag: '🇺🇾', first: ['Federico', 'Rodrigo', 'Darwin', 'Ronald', 'José María', 'Mathías', 'Manuel', 'Facundo', 'Nicolás', 'Agustín', 'Maximiliano', 'Sebastián', 'Brian', 'Luciano', 'Giorgian', 'Santiago'], last: ['Valverde', 'Bentancur', 'Núñez', 'Araújo', 'Giménez', 'Olivera', 'Ugarte', 'Pellistri', 'De la Cruz', 'Rodríguez', 'Cáceres', 'Suárez', 'Viña', 'Torreira', 'Arrascaeta', 'Bueno', 'Fernández', 'Sosa'] },
    PE: { flag: '🇵🇪', first: ['Paolo', 'André', 'Renato', 'Luis', 'Pedro', 'Yoshimar', 'Christian', 'Alexander', 'Gianluca', 'Piero', 'Edison', 'Bryan', 'Joao', 'Oliver', 'Kevin', 'Carlos'], last: ['Guerrero', 'Carrillo', 'Tapia', 'Advíncula', 'Gallese', 'Yotún', 'Cueva', 'Callens', 'Lapadula', 'Quispe', 'Flores', 'Reyna', 'Grimaldo', 'Sonne', 'Zambrano', 'Peña', 'Chávez', 'Huamán'] },
    PY: { flag: '🇵🇾', first: ['Miguel', 'Julio', 'Gustavo', 'Omar', 'Ramón', 'Mathías', 'Diego', 'Antonio', 'Junior', 'Fabián', 'Gastón', 'Alejandro', 'Roberto', 'Óscar'], last: ['Almirón', 'Enciso', 'Gómez', 'Alderete', 'Sosa', 'Villasanti', 'Gómez', 'Sanabria', 'Alonso', 'Balbuena', 'Benítez', 'Romero', 'Cardozo', 'Cáceres', 'Galeano', 'Ojeda'] },
    BO: { flag: '🇧🇴', first: ['Marcelo', 'Ramiro', 'Carlos', 'Miguel', 'Henry', 'Ervin', 'Héctor', 'Diego', 'Luis', 'Jairo', 'Moisés', 'Robson', 'Gabriel', 'Fernando'], last: ['Moreno', 'Vaca', 'Lampe', 'Terceros', 'Vaca', 'Justiniano', 'Cuéllar', 'Bejarano', 'Haquín', 'Villarroel', 'Algarañaz', 'Arce', 'Quiroga', 'Saavedra', 'Chura'] },
    VE: { flag: '🇻🇪', first: ['Salomón', 'Yeferson', 'Yangel', 'Darwin', 'Tomás', 'Josef', 'Jhon', 'Eduard', 'Jefferson', 'Telasco', 'Wilker', 'Cristian', 'Kervin', 'Jon'], last: ['Rondón', 'Soteldo', 'Herrera', 'Machís', 'Rincón', 'Martínez', 'Chancellor', 'Bello', 'Savarino', 'Segovia', 'Ángel', 'Cásseres', 'Aramburu', 'Osorio', 'Navarro', 'Ferraresi'] },
    BE: { flag: '🇧🇪', first: ['Kevin', 'Romelu', 'Youri', 'Leandro', 'Jérémy', 'Charles', 'Arthur', 'Thibaut', 'Wout', 'Hans', 'Amadou', 'Lois', 'Zeno', 'Maxim', 'Aster', 'Johan'], last: ['De Bruyne', 'Lukaku', 'Tielemans', 'Trossard', 'Doku', 'De Ketelaere', 'Theate', 'Faes', 'Vanaken', 'Onana', 'Openda', 'Debast', 'Vranckx', 'De Cuyper', 'Vermeeren', 'Mangala', 'Castagne'] },
    TR: { flag: '🇹🇷', first: ['Arda', 'Kenan', 'Hakan', 'Ferdi', 'Mert', 'Barış', 'Orkun', 'Kerem', 'Çağlar', 'Abdülkerim', 'Salih', 'Uğurcan', 'İsmail', 'Oğuz', 'Semih', 'Yunus', 'Emre'], last: ['Güler', 'Yıldız', 'Çalhanoğlu', 'Kadıoğlu', 'Müldür', 'Yılmaz', 'Kökçü', 'Aktürkoğlu', 'Söyüncü', 'Bardakcı', 'Özcan', 'Çakır', 'Yüksek', 'Aydın', 'Kılıçsoy', 'Akgün', 'Demiral'] },
    GB: { flag: '🇬🇧', first: ['Scott', 'Andrew', 'John', 'Callum', 'Kieran', 'Billy', 'Ryan', 'Lewis', 'Craig', 'Lyndon', 'Che', 'Stuart', 'Angus', 'Grant', 'Fraser'], last: ['McTominay', 'Robertson', 'McGinn', 'McGregor', 'Tierney', 'Gilmour', 'Christie', 'Ferguson', 'Gordon', 'Dykes', 'Adams', 'Armstrong', 'Hanley', 'Hendry', 'Shankland', 'Forrest', 'Kenny'] },
    SA: { flag: '🇸🇦', first: ['Salem', 'Saud', 'Firas', 'Mohammed', 'Abdulrahman', 'Nasser', 'Hassan', 'Ali', 'Sultan', 'Abdullah', 'Yasser', 'Saleh', 'Faisal', 'Ayman', 'Musab'], last: ['Al-Dawsari', 'Abdulhamid', 'Al-Buraikan', 'Kanno', 'Al-Shahrani', 'Al-Owais', 'Tambakti', 'Al-Ghannam', 'Al-Amri', 'Al-Shehri', 'Al-Najei', 'Al-Faraj', 'Ghareeb', 'Yahya', 'Al-Juwayr'] },
    XX: { flag: '🌍', first: ['Mohamed', 'Victor', 'Alexander', 'Luis', 'Kim', 'Takumi', 'Dušan', 'Khvicha', 'Martin', 'Erling', 'Rasmus', 'Kaoru', 'Ivan', 'Mykhailo', 'Youssef', 'Achraf', 'Sadio', 'Edmond', 'Christian', 'Piotr', 'Hwang', 'Darwin', 'Federico', 'Ronald', 'Jhon'],
      last: ['Salah', 'Osimhen', 'Isak', 'Díaz', 'Min-jae', 'Minamino', 'Vlahović', 'Kvaratskhelia', 'Ødegaard', 'Haaland', 'Højlund', 'Mitoma', 'Perišić', 'Mudryk', 'En-Nesyri', 'Hakimi', 'Mané', 'Tapsoba', 'Pulisic', 'Zieliński', 'Hee-chan', 'Núñez', 'Valverde', 'Araújo', 'Durán', 'Kudus', 'Onana', 'Ndidi'] },
  };
  const COUNTRY_NAT = { England: 'EN', Spain: 'ES', Italy: 'IT', Germany: 'DE', France: 'FR', Portugal: 'PT', Netherlands: 'NL', Argentina: 'AR', Brazil: 'BR', Mexico: 'MX', Ecuador: 'EC', Colombia: 'CO', Chile: 'CL', Uruguay: 'UY', Peru: 'PE', Paraguay: 'PY', Bolivia: 'BO', Venezuela: 'VE', Belgium: 'BE', Turkey: 'TR', Scotland: 'GB', 'Saudi Arabia': 'SA' };
  // nacionalidades extranjeras más comunes según el país de la liga
  const FOREIGN = {
    EN: ['FR', 'ES', 'BR', 'PT', 'NL', 'DE', 'AR', 'XX', 'XX'], ES: ['AR', 'BR', 'FR', 'PT', 'XX', 'EC'],
    IT: ['AR', 'BR', 'FR', 'NL', 'XX', 'XX'], DE: ['FR', 'NL', 'XX', 'XX', 'BR'], FR: ['XX', 'XX', 'BR', 'PT', 'ES'],
    PT: ['BR', 'BR', 'AR', 'XX', 'ES'], NL: ['XX', 'DE', 'BR', 'XX'], AR: ['XX', 'BR', 'EC'], BR: ['AR', 'EC', 'XX'],
    MX: ['AR', 'EC', 'XX', 'BR'], EC: ['AR', 'XX', 'MX'],
    CO: ['AR', 'VE', 'UY', 'EC'], CL: ['AR', 'UY', 'CO', 'VE'], UY: ['AR', 'BR', 'CO'], PE: ['AR', 'CO', 'UY', 'VE'], PY: ['AR', 'UY', 'BR', 'CO'],
    BO: ['AR', 'BR', 'PY', 'CO'], VE: ['CO', 'AR', 'UY'], BE: ['NL', 'FR', 'XX', 'XX', 'DE'], TR: ['XX', 'XX', 'BR', 'FR', 'NL'], GB: ['EN', 'XX', 'XX', 'NL'],
    SA: ['BR', 'XX', 'XX', 'FR', 'PT', 'AR'],
  };

  // ───────────── Posiciones ─────────────
  const POSITIONS = ['GK', 'RB', 'CB', 'LB', 'CDM', 'CM', 'CAM', 'RW', 'LW', 'ST'];
  const POS_GROUP = { GK: 'GK', RB: 'DEF', CB: 'DEF', LB: 'DEF', CDM: 'MID', CM: 'MID', CAM: 'MID', RW: 'ATT', LW: 'ATT', ST: 'ATT' };
  // compatibilidad para alinear jugadores fuera de su puesto (penalización en media)
  const POS_COMPAT = {
    GK: { GK: 0 }, CB: { CB: 0, CDM: 4, RB: 5, LB: 5 }, RB: { RB: 0, LB: 3, CB: 5, RW: 5, CM: 7 }, LB: { LB: 0, RB: 3, CB: 5, LW: 5, CM: 7 },
    CDM: { CDM: 0, CM: 2, CB: 5, CAM: 7 }, CM: { CM: 0, CDM: 2, CAM: 2, RW: 6, LW: 6 }, CAM: { CAM: 0, CM: 2, RW: 4, LW: 4, ST: 5 },
    RW: { RW: 0, LW: 2, CAM: 4, ST: 4, RB: 7 }, LW: { LW: 0, RW: 2, CAM: 4, ST: 4, LB: 7 }, ST: { ST: 0, CAM: 4, RW: 4, LW: 4 },
  };
  const SQUAD_TEMPLATE = ['GK', 'GK', 'GK', 'RB', 'RB', 'CB', 'CB', 'CB', 'CB', 'LB', 'LB', 'CDM', 'CDM', 'CM', 'CM', 'CM', 'CAM', 'RW', 'RW', 'LW', 'LW', 'ST', 'ST', 'ST'];

  const FORMATIONS = {
    '4-3-3':   { slots: ['GK', 'RB', 'CB', 'CB', 'LB', 'CM', 'CDM', 'CM', 'RW', 'ST', 'LW'], coords: [[50, 92], [85, 72], [62, 76], [38, 76], [15, 72], [70, 52], [50, 60], [30, 52], [80, 25], [50, 18], [20, 25]] },
    '4-4-2':   { slots: ['GK', 'RB', 'CB', 'CB', 'LB', 'RW', 'CM', 'CM', 'LW', 'ST', 'ST'], coords: [[50, 92], [85, 72], [62, 76], [38, 76], [15, 72], [85, 46], [60, 52], [40, 52], [15, 46], [62, 20], [38, 20]] },
    '4-2-3-1': { slots: ['GK', 'RB', 'CB', 'CB', 'LB', 'CDM', 'CDM', 'RW', 'CAM', 'LW', 'ST'], coords: [[50, 92], [85, 72], [62, 76], [38, 76], [15, 72], [62, 58], [38, 58], [82, 36], [50, 38], [18, 36], [50, 16]] },
    '3-5-2':   { slots: ['GK', 'CB', 'CB', 'CB', 'RB', 'CDM', 'CM', 'CM', 'LB', 'ST', 'ST'], coords: [[50, 92], [72, 76], [50, 78], [28, 76], [90, 50], [50, 58], [68, 46], [32, 46], [10, 50], [62, 20], [38, 20]] },
    '5-3-2':   { slots: ['GK', 'RB', 'CB', 'CB', 'CB', 'LB', 'CM', 'CDM', 'CM', 'ST', 'ST'], coords: [[50, 92], [90, 66], [70, 76], [50, 78], [30, 76], [10, 66], [68, 50], [50, 56], [32, 50], [62, 22], [38, 22]] },
    '4-1-4-1': { slots: ['GK', 'RB', 'CB', 'CB', 'LB', 'CDM', 'RW', 'CM', 'CM', 'LW', 'ST'], coords: [[50, 92], [85, 72], [62, 76], [38, 76], [15, 72], [50, 60], [84, 40], [62, 44], [38, 44], [16, 40], [50, 18]] },
    '4-4-2 rombo': { slots: ['GK', 'RB', 'CB', 'CB', 'LB', 'CDM', 'CM', 'CM', 'CAM', 'ST', 'ST'], coords: [[50, 92], [85, 72], [62, 76], [38, 76], [15, 72], [50, 60], [70, 48], [30, 48], [50, 36], [62, 18], [38, 18]] },
    '4-3-1-2': { slots: ['GK', 'RB', 'CB', 'CB', 'LB', 'CM', 'CDM', 'CM', 'CAM', 'ST', 'ST'], coords: [[50, 92], [85, 72], [62, 76], [38, 76], [15, 72], [70, 52], [50, 60], [30, 52], [50, 36], [62, 18], [38, 18]] },
    '4-2-2-2': { slots: ['GK', 'RB', 'CB', 'CB', 'LB', 'CDM', 'CDM', 'CAM', 'CAM', 'ST', 'ST'], coords: [[50, 92], [85, 72], [62, 76], [38, 76], [15, 72], [62, 58], [38, 58], [76, 36], [24, 36], [60, 18], [40, 18]] },
    '4-3-2-1': { slots: ['GK', 'RB', 'CB', 'CB', 'LB', 'CM', 'CDM', 'CM', 'CAM', 'CAM', 'ST'], coords: [[50, 92], [85, 72], [62, 76], [38, 76], [15, 72], [70, 52], [50, 60], [30, 52], [64, 34], [36, 34], [50, 16]] },
    '4-5-1':   { slots: ['GK', 'RB', 'CB', 'CB', 'LB', 'RW', 'CM', 'CDM', 'CM', 'LW', 'ST'], coords: [[50, 92], [85, 72], [62, 76], [38, 76], [15, 72], [86, 44], [64, 48], [50, 58], [36, 48], [14, 44], [50, 18]] },
    '3-4-3':   { slots: ['GK', 'CB', 'CB', 'CB', 'RB', 'CM', 'CM', 'LB', 'RW', 'ST', 'LW'], coords: [[50, 92], [72, 76], [50, 78], [28, 76], [90, 50], [62, 52], [38, 52], [10, 50], [80, 24], [50, 18], [20, 24]] },
    '3-4-2-1': { slots: ['GK', 'CB', 'CB', 'CB', 'RB', 'CDM', 'CDM', 'LB', 'CAM', 'CAM', 'ST'], coords: [[50, 92], [72, 76], [50, 78], [28, 76], [90, 50], [62, 56], [38, 56], [10, 50], [64, 32], [36, 32], [50, 16]] },
    '5-4-1':   { slots: ['GK', 'RB', 'CB', 'CB', 'CB', 'LB', 'RW', 'CM', 'CM', 'LW', 'ST'], coords: [[50, 92], [90, 66], [70, 76], [50, 78], [30, 76], [10, 66], [84, 44], [60, 50], [40, 50], [16, 44], [50, 20]] },
  };

  // ───────────── Resistencia y desgaste ─────────────
  // carga física relativa de cada puesto (un portero apenas corre; laterales y mediocentros, muchísimo)
  const WORKLOAD = { GK: 0.35, CB: 0.8, RB: 1.15, LB: 1.15, CDM: 1.05, CM: 1.15, CAM: 1.0, RW: 1.1, LW: 1.1, ST: 0.95 };
  const STA_BASE = { GK: 62, CB: 70, RB: 78, LB: 78, CDM: 76, CM: 78, CAM: 72, RW: 76, LW: 76, ST: 70 };
  /** Resistencia del jugador (40-99). Determinista; se guarda en p.sta la primera vez. */
  function staOf(p) {
    if (p.sta) return p.sta;
    const rng = makeRng('sta:' + p.id + ':' + p.name);
    const ageF = p.age <= 23 ? 4 : p.age <= 29 ? 2 : p.age <= 32 ? -3 : -9;
    p.sta = Math.round(Math.max(40, Math.min(99, rng.normal((STA_BASE[p.pos] || 72) + ageF + (p.ovr - 72) * 0.25, 7))));
    return p.sta;
  }
  /** Multiplicador de desgaste: puesto × (menos resistencia = más desgaste). */
  const drainFactor = (p, slot) => (WORKLOAD[slot || p.pos] ?? 1) * (1.55 - staOf(p) / 100);

  // ───────────── Valor y salario ─────────────
  function playerValue(ovr, age, pot) {
    const base = Math.pow(1.24, ovr - 60) * 180000; // ~0.2M a 60, ~25M a 82, ~150M a 90
    const ageF = age <= 21 ? 1.35 : age <= 24 ? 1.2 : age <= 28 ? 1 : age <= 30 ? 0.75 : age <= 32 ? 0.5 : 0.28;
    const potF = 1 + Math.max(0, pot - ovr) * 0.035;
    return roundMoney(base * ageF * potF);
  }
  function playerWage(ovr, rep) {
    return roundMoney(Math.pow(1.17, ovr - 60) * 2500 * (0.7 + rep * 0.12)); // semanal
  }
  function roundMoney(v) {
    if (v >= 1e6) return Math.round(v / 1e5) * 1e5;
    if (v >= 1e4) return Math.round(v / 1e3) * 1e3;
    return Math.round(v / 100) * 100;
  }

  // ───────────── Generación de plantillas ─────────────
  /**
   * Crea la plantilla de un club. Determinista: mismo club → misma plantilla.
   * @param team {id, name, reputation}
   * @param league {id, avgOverall, country}
   * @param realPlayers jugadores reales opcionales [{name, position, age, overall, potential}]
   */
  function buildSquad(team, league, realPlayers, idPrefix) {
    const rng = makeRng('squad:' + team.id + ':' + league.id);
    const rep = team.reputation || 3;
    const teamAvg = (league.avgOverall || 72) + (rep - 3) * 2.6;
    const localNat = COUNTRY_NAT[league.country] || 'XX';
    const foreignShare = { EN: .6, ES: .38, IT: .55, DE: .5, FR: .45, PT: .5, NL: .4, AR: .12, BR: .1, MX: .3, EC: .15, CO: .1, CL: .15, UY: .08, PE: .2, PY: .12, BO: .18, VE: .1, BE: .5, TR: .45, GB: .45, SA: .4 }[localNat] ?? .3;
    const usedNames = new Set();
    const squad = [];
    let n = 0;
    const nextId = () => `${idPrefix || team.id}-${++n}`;

    const real = (realPlayers || []).map(p => ({
      id: nextId(), name: p.name, nat: p.nat || localNat, pos: POSITIONS.includes(p.position) ? p.position : 'CM',
      age: p.age, ovr: p.overall, pot: Math.max(p.potential || p.overall, p.overall), real: true,
      ...(Array.isArray(p.attrs) ? { attrs: p.attrs.slice(0, 6), attrsOvr: p.overall } : {}), ...(p.num ? { realNum: p.num } : {}),
    }));
    real.forEach(p => usedNames.add(p.name));

    // completar la plantilla hasta el modelo de 24 jugadores
    let need = SQUAD_TEMPLATE.slice();
    let fillAvg = null;
    if (real.length >= 18) {
      // plantilla real completa: solo completar el mínimo por línea, con nivel de suplente
      const minNeed = { GK: [3, 'GK'], DEF: [7, 'CB'], MID: [6, 'CM'], ATT: [5, 'ST'] };
      need = [];
      for (const [g, [min, pos]] of Object.entries(minNeed)) for (let k = real.filter(p => POS_GROUP[p.pos] === g).length; k < min; k++) need.push(pos);
      const sorted = real.map(p => p.ovr).sort((a, b) => a - b);
      fillAvg = sorted[Math.floor(sorted.length * 0.3)];
    } else for (const p of real) {
      const i = need.indexOf(p.pos);
      if (i >= 0) need.splice(i, 1);
      else need.splice(need.findIndex(x => POS_GROUP[x] === POS_GROUP[p.pos]) >>> 0, 1);
    }
    const starters = new Set([0, 3, 5, 6, 9, 11, 13, 14, 17, 19, 21]); // índices del template que suelen ser titulares
    const generated = need.map((pos, i) => {
      const nat = rng.chance(foreignShare) ? rng.pick(FOREIGN[localNat] || ['XX']) : localNat;
      const pool = NAMES[nat] || NAMES.XX;
      let name;
      for (let tries = 0; tries < 20; tries++) {
        name = `${rng.pick(pool.first)} ${rng.pick(pool.last)}`;
        if (!usedNames.has(name)) break;
      }
      usedNames.add(name);
      const isStarter = starters.has(i) && real.length === 0;
      const age = Math.max(17, Math.min(36, Math.round(rng.normal(isStarter ? 27 : 24.5, 4))));
      let ovr = fillAvg != null ? rng.normal(fillAvg - 4, 2) : rng.normal(teamAvg + (isStarter ? 2 : -3), 3.2);
      if (pos === 'GK' && i > 0) ovr -= 4;
      if (age <= 20) ovr -= 5;
      ovr = Math.round(Math.max(48, Math.min(91, ovr)));
      const growth = age <= 19 ? rng.int(8, 18) : age <= 22 ? rng.int(4, 12) : age <= 25 ? rng.int(1, 6) : age <= 28 ? rng.int(0, 2) : 0;
      return { id: nextId(), name, nat, pos, age, ovr, pot: Math.min(94, ovr + growth) };
    });

    for (const p of [...real, ...generated]) {
      squad.push(finalizePlayer(p, rep, rng));
    }
    // dorsales
    const taken = new Set();
    // dorsales reales primero (sin repetir)
    for (const p of squad) if (p.realNum >= 1 && p.realNum <= 99 && !taken.has(p.realNum)) { p.num = p.realNum; taken.add(p.realNum); }
    const prefer = { GK: [1, 13, 25], RB: [2, 12, 22], CB: [4, 5, 3, 15, 24], LB: [3, 12, 18], CDM: [6, 16, 18], CM: [8, 14, 16, 20], CAM: [10, 20, 21], RW: [7, 11, 17], LW: [11, 7, 19], ST: [9, 19, 29] };
    // los porteros eligen primero (el 1 es del portero titular); el resto nunca coge el 1
    squad.filter(p => !p.num).sort((a, b) => (b.pos === 'GK') - (a.pos === 'GK') || b.ovr - a.ovr).forEach(p => {
      const free = [...Array(99).keys()].map(x => x + 1).filter(x => !taken.has(x) && (p.pos === 'GK' || x !== 1));
      const num = (prefer[p.pos] || []).find(x => !taken.has(x)) || free.find(x => x > 1 && x <= 30) || free[0];
      taken.add(num); p.num = num;
    });
    squad.sort((a, b) => b.ovr - a.ovr);
    return squad;
  }

  function finalizePlayer(p, rep, rng) {
    return {
      ...p,
      value: playerValue(p.ovr, p.age, p.pot),
      wage: playerWage(p.ovr, rep),
      contract: (rng ? rng.int(1, 5) : 3),
      fit: 100, mor: 70, form: [], inj: 0, sus: 0, yc: 0,
      s: { apps: 0, g: 0, a: 0, cs: 0, yc: 0, rc: 0, rt: 0, motm: 0 },
    };
  }

  function generateYouth(team, league, seed) {
    const rng = makeRng(seed);
    const nat = rng.chance(.8) ? (COUNTRY_NAT[league.country] || 'XX') : 'XX';
    const pos = rng.pick(SQUAD_TEMPLATE.slice(3));
    const base = (league.avgOverall || 72) + ((team.reputation || 3) - 3) * 3 - 14;
    const ovr = Math.round(Math.max(45, rng.normal(base, 4)));
    const pool = NAMES[nat] || NAMES.XX;
    return finalizePlayer({
      id: `Y-${seed}`, name: `${rng.pick(pool.first)} ${rng.pick(pool.last)}`, nat, pos,
      age: rng.int(16, 18), ovr, pot: Math.min(93, ovr + rng.int(12, 28)),
    }, team.reputation || 3, rng);
  }

  const api = {
    hashString, makeRng, NAMES, POSITIONS, POS_GROUP, POS_COMPAT, FORMATIONS, WORKLOAD, staOf, drainFactor,
    playerValue, playerWage, roundMoney, buildSquad, generateYouth, finalizePlayer,
    flag: nat => NAMES[nat]?.flag || (/^[A-Z]{2}$/.test(nat || '') && nat !== 'XX' ? String.fromCodePoint(...[...nat].map(c => 0x1F1E6 + c.charCodeAt(0) - 65)) : NAMES.XX.flag),
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CareerCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
