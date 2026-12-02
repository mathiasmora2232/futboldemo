"""
Fuente de datos de ligas (top 5 europeas: temporada 2026/27; resto: 2025/26 en Europa, 2025 en América).

Cada equipo: (nombre, código corto, reputación 1-5, [alias o ID forzado del datapack para el escudo])
La reputación define el nivel de la plantilla generada (5 = élite, 1 = modesto).
Ejecuta `python3 tools/build_leagues.py` para regenerar src/data/leagues.json.
"""

# país -> (código, nombre es, nombre en, continente, rango de IDs del datapack donde viven sus clubes)
COUNTRIES = {
    "England":     ("EN", "Inglaterra", "England", "europe", (800, 1000)),
    "Spain":       ("ES", "España", "Spain", "europe", (2820, 2970)),
    "Italy":       ("IT", "Italia", "Italy", "europe", (1556, 1640)),
    "Germany":     ("DE", "Alemania", "Germany", "europe", (1185, 1292)),
    "France":      ("FR", "Francia", "France", "europe", (1110, 1185)),
    "Portugal":    ("PT", "Portugal", "Portugal", "europe", (2320, 2372)),
    "Netherlands": ("NL", "Países Bajos", "Netherlands", "europe", (1959, 2010)),
    "Argentina":   ("AR", "Argentina", "Argentina", "americas", (97, 200)),
    "Brazil":      ("BR", "Brasil", "Brazil", "americas", (395, 441)),
    "Mexico":      ("MX", "México", "Mexico", "americas", (1860, 1881)),
    "Ecuador":     ("EC", "Ecuador", "Ecuador", "americas", (757, 781)),
    "Colombia":    ("CO", "Colombia", "Colombia", "americas", (568, 590)),
    "Chile":       ("CL", "Chile", "Chile", "americas", (505, 537)),
    "Uruguay":     ("UY", "Uruguay", "Uruguay", "americas", (3329, 3346)),
    "Peru":        ("PE", "Perú", "Peru", "americas", (2153, 2207)),
    "Paraguay":    ("PY", "Paraguay", "Paraguay", "americas", (2137, 2152)),
    "Bolivia":     ("BO", "Bolivia", "Bolivia", "americas", (335, 348)),
    "Venezuela":   ("VE", "Venezuela", "Venezuela", "americas", (3361, 3380)),
    "Belgium":     ("BE", "Bélgica", "Belgium", "europe", (276, 325)),
    "Turkey":      ("TR", "Turquía", "Turkey", "europe", (3125, 3225)),
    "Scotland":    ("SC", "Escocia", "Scotland", "europe", (2580, 2640)),
    "Saudi Arabia": ("SA", "Arabia Saudí", "Saudi Arabia", "asia", (2565, 2581)),
}

# id, nombre, país, tier, competición del datapack (logo), media de la liga
LEAGUES = [
    ("PL", "Premier League", "England", 1, 2270, 80, [
        ("Arsenal", "ARS", 5, []), ("Aston Villa", "AVL", 4, []), ("Bournemouth", "BOU", 3, ["AFC Bournemouth"]),
        ("Brentford", "BRE", 3, []), ("Brighton", "BHA", 3, ["Brighton & Hove Albion"]), ("Coventry City", "COV", 2, ["Coventry"]),
        ("Chelsea", "CHE", 5, []), ("Crystal Palace", "CRY", 3, []), ("Everton", "EVE", 3, []),
        ("Fulham", "FUL", 3, []), ("Leeds United", "LEE", 2, ["Leeds"]), ("Liverpool", "LIV", 5, []),
        ("Manchester City", "MCI", 5, []), ("Manchester United", "MUN", 4, ["Manchester Utd"]),
        ("Newcastle United", "NEW", 4, ["Newcastle"]), ("Nottingham Forest", "NFO", 3, ["Nott'm Forest", "Nottingham"]),
        ("Sunderland", "SUN", 2, []), ("Tottenham", "TOT", 4, ["Tottenham Hotspur"]),
        ("Hull City", "HUL", 2, ["Hull"]), ("Ipswich Town", "IPS", 3, ["Ipswich"]),
    ]),
    ("CH", "Championship", "England", 2, 2280, 72, [
        ("Birmingham City", "BIR", 2, ["Birmingham"]), ("Blackburn Rovers", "BLB", 2, ["Blackburn"]),
        ("Bristol City", "BRC", 2, []), ("Charlton Athletic", "CHA", 1, ["Charlton"]),
        ("Burnley", "BUR", 2, []), ("Derby County", "DER", 2, ["Derby"]),
        ("West Ham", "WHU", 3, ["West Ham United"]), ("Wolverhampton", "WOL", 3, ["Wolves"]),
        ("Bolton Wanderers", "BOL", 2, [824, "Bolton"]), ("Middlesbrough", "MID", 2, []),
        ("Millwall", "MIL", 2, []), ("Norwich City", "NOR", 2, ["Norwich"]),
        ("Lincoln City", "LIN", 1, [914]), ("Portsmouth", "POR", 2, []),
        ("Preston North End", "PNE", 2, ["Preston"]), ("QPR", "QPR", 2, ["Queens Park Rangers"]),
        ("Sheffield United", "SHU", 3, ["Sheffield Utd"]), ("Cardiff City", "CAR", 2, [841]),
        ("Southampton", "SOU", 3, []), ("Stoke City", "STK", 2, ["Stoke"]),
        ("Swansea City", "SWA", 2, ["Swansea"]), ("Watford", "WAT", 2, []),
        ("West Brom", "WBA", 2, ["West Bromwich Albion", "West Bromwich"]), ("Wrexham", "WRX", 2, []),
    ]),
    ("LL", "LaLiga", "Spain", 1, 6790, 79, [
        ("Alavés", "ALA", 2, ["Deportivo Alavés", "Alaves"]), ("Athletic Club", "ATH", 4, ["Athletic Bilbao"]),
        ("Atlético Madrid", "ATM", 5, []), ("FC Barcelona", "BAR", 5, ["Barcelona"]),
        ("Celta de Vigo", "CEL", 3, ["Celta Vigo", "Celta"]), ("Elche", "ELC", 2, []),
        ("Espanyol", "ESP", 2, []), ("Getafe", "GET", 2, []), ("Deportivo de La Coruña", "DEP", 3, [2877, "Dep. A Coruña", "Deportivo La Coruña"]),
        ("Levante", "LEV", 2, []), ("Málaga", "MAL", 2, [2898]), ("Osasuna", "OSA", 3, []),
        ("Rayo Vallecano", "RAY", 2, []), ("Real Betis", "BET", 4, ["Betis"]), ("Real Madrid", "RMA", 5, []),
        ("Racing de Santander", "RAC", 2, [2914, "Racing Sant", "Racing Santander"]), ("Real Sociedad", "RSO", 3, []), ("Sevilla FC", "SEV", 3, ["Sevilla"]),
        ("Valencia", "VAL", 3, []), ("Villarreal", "VIL", 4, []),
    ]),
    ("SA", "Serie A", "Italy", 1, 3890, 78, [
        ("Atalanta", "ATA", 4, []), ("Bologna", "BOL", 3, []), ("Cagliari", "CAG", 2, []),
        ("Como", "COM", 3, []), ("Frosinone", "FRO", 1, [1592]), ("Fiorentina", "FIO", 3, []),
        ("Genoa", "GEN", 2, []), ("Monza", "MNZ", 2, [3789]), ("Inter", "INT", 5, ["Inter Milan"]),
        ("Juventus", "JUV", 5, []), ("Lazio", "LAZ", 3, []), ("Lecce", "LEC", 2, []),
        ("AC Milan", "MIL", 4, ["Milan"]), ("Napoli", "NAP", 5, []), ("Parma", "PAR", 2, []),
        ("Venezia", "VNZ", 2, [3783]), ("Roma", "ROM", 4, ["AS Roma"]), ("Sassuolo", "SAS", 2, []),
        ("Torino", "TOR", 2, []), ("Udinese", "UDI", 2, [1642]),
    ]),
    ("BL", "Bundesliga", "Germany", 1, 3150, 77, [
        ("FC Augsburg", "FCA", 2, ["Augsburg"]), ("Union Berlin", "FCU", 2, []), ("Werder Bremen", "SVW", 2, []),
        ("Borussia Dortmund", "BVB", 4, ["Dortmund"]), ("Eintracht Frankfurt", "SGE", 3, ["Frankfurt"]),
        ("SC Freiburg", "SCF", 3, ["Freiburg"]), ("Hamburger SV", "HSV", 2, ["Hamburg"]),
        ("Elversberg", "ELV", 1, [1264]), ("Hoffenheim", "TSG", 3, []),
        ("1. FC Köln", "KOE", 2, ["Köln", "FC Köln"]), ("RB Leipzig", "RBL", 4, []),
        ("Bayer Leverkusen", "B04", 4, ["Leverkusen"]), ("Mainz 05", "M05", 2, ["Mainz"]),
        ("Mönchengladbach", "BMG", 2, [1219, "Gladbach"]), ("Bayern Munich", "BAY", 5, ["Bayern München"]),
        ("Paderborn", "PAD", 1, [1256, "Paderborn 07"]), ("VfB Stuttgart", "VFB", 3, ["Stuttgart"]), ("Schalke 04", "S04", 3, [1231]),
    ]),
    ("L1", "Ligue 1", "France", 1, 2980, 76, [
        ("Angers", "ANG", 1, []), ("Auxerre", "AUX", 2, []), ("Brest", "BRE", 2, ["Stade Brestois"]),
        ("Le Havre", "HAC", 1, []), ("Lens", "RCL", 3, []), ("Lille", "LIL", 3, ["LOSC"]),
        ("Lorient", "LOR", 1, []), ("Lyon", "OL", 3, ["Olympique Lyon", "Olympique Lyonnais"]),
        ("Marseille", "OM", 4, ["Olympique Marseille"]), ("Le Mans", "LMA", 1, [1152]), ("Monaco", "MON", 4, ["AS Monaco"]),
        ("Troyes", "TRO", 1, [1136]), ("Nice", "NIC", 3, ["OGC Nice"]), ("Paris FC", "PFC", 2, []),
        ("PSG", "PSG", 5, ["Paris Saint-Germain", "Paris SG"]), ("Rennes", "REN", 3, ["Stade Rennais"]),
        ("Strasbourg", "RCS", 3, []), ("Toulouse", "TFC", 2, []),
    ]),
    ("PPL", "Liga Portugal", "Portugal", 1, 5610, 72, [
        ("Alverca", "ALV", 1, []), ("Arouca", "ARO", 1, []), ("Académico de Viseu", "VIS", 1, [4097, "Académico de Viseu FC"]),
        ("Benfica", "BEN", 4, []), ("Sporting Braga", "BRA", 3, ["Braga"]), ("Casa Pia", "CPA", 1, []),
        ("Estoril", "EST", 2, ["Estoril Praia"]), ("Estrela Amadora", "EAM", 1, ["Estrela"]),
        ("Famalicão", "FAM", 2, []), ("Gil Vicente", "GIL", 2, []), ("Moreirense", "MOR", 1, []),
        ("Nacional", "NAC", 1, []), ("FC Porto", "FCP", 4, ["Porto"]), ("Rio Ave", "RIO", 1, []),
        ("Santa Clara", "SCL", 2, []), ("Sporting CP", "SCP", 4, ["Sporting"]), ("Marítimo", "MAR", 2, [2348, "Marítimo da Madeira"]),
        ("Vitória SC", "VSC", 2, [2370]),
    ]),
    ("ERE", "Eredivisie", "Netherlands", 1, 5030, 72, [
        ("Ajax", "AJA", 4, []), ("AZ Alkmaar", "AZ", 3, ["AZ"]), ("Excelsior", "EXC", 1, []),
        ("Feyenoord", "FEY", 4, []), ("Fortuna Sittard", "FOR", 1, []), ("Go Ahead Eagles", "GAE", 2, [1980]),
        ("Groningen", "GRO", 2, []), ("Heerenveen", "HEE", 2, []), ("Willem II", "WIL", 1, [2005]),
        ("Cambuur", "CAM", 1, [1995, "SC Cambuur"]), ("NEC", "NEC", 2, ["NEC Nijmegen"]), ("PEC Zwolle", "PEC", 1, []),
        ("PSV", "PSV", 4, ["PSV Eindhoven"]), ("Sparta Rotterdam", "SPA", 1, []), ("Telstar", "TEL", 1, []),
        ("Twente", "TWE", 3, ["FC Twente"]), ("Utrecht", "UTR", 3, ["FC Utrecht"]), ("ADO Den Haag", "ADO", 2, [1960]),
    ]),
    ("LMX", "Liga MX", "Mexico", 1, 10320, 73, [
        ("Club América", "AME", 4, ["América"]), ("Atlas", "ATS", 2, []), ("Atlético San Luis", "ASL", 2, []),
        ("Cruz Azul", "CAZ", 4, []), ("Guadalajara", "GDL", 3, ["Chivas"]), ("FC Juárez", "JUA", 2, ["Juárez"]),
        ("León", "LEO", 3, [3755]), ("Atlante", "ATL", 2, [1862, "Atlante FC"]), ("Monterrey", "MTY", 4, []),
        ("Necaxa", "NEC", 2, []), ("Pachuca", "PAC", 3, []), ("Puebla", "PUE", 1, []),
        ("Pumas UNAM", "PUM", 3, [1876]), ("Querétaro", "QRO", 1, []), ("Santos Laguna", "SAN", 2, []),
        ("Tigres UANL", "TIG", 4, ["Tigres"]), ("Tijuana", "TIJ", 2, [3466]), ("Toluca", "TOL", 4, []),
    ]),
    ("LPF", "Liga Profesional", "Argentina", 1, 830, 72, [
        ("Aldosivi", "ALD", 1, []), ("Argentinos Juniors", "ARG", 3, []), ("Atlético Tucumán", "ATU", 2, []),
        ("Banfield", "BAN", 2, []), ("Barracas Central", "BAR", 1, []), ("Belgrano", "BEL", 2, [105]),
        ("Boca Juniors", "BOC", 5, []), ("Central Córdoba", "CCO", 2, [5135]),
        ("Defensa y Justicia", "DYJ", 2, []), ("Deportivo Riestra", "RIE", 1, [5534]),
        ("Estudiantes", "EST", 3, ["Estudiantes LP"]), ("Gimnasia La Plata", "GIM", 2, ["Gimnasia LP", "Gimnasia"]),
        ("Estudiantes de Río Cuarto", "ERC", 1, [6128, "Asociación Atlética Estudiantes"]), ("Huracán", "HUR", 3, []), ("Independiente", "IND", 3, []),
        ("Independiente Rivadavia", "IRV", 2, ["Indep. Rivadavia"]), ("Instituto", "INS", 1, []),
        ("Lanús", "LAN", 3, []), ("Newell's Old Boys", "NOB", 2, []), ("Platense", "PLA", 2, []),
        ("Racing Club", "RAC", 4, ["Racing"]), ("River Plate", "RIV", 5, []), ("Rosario Central", "ROS", 3, []),
        ("San Lorenzo", "SLO", 3, []), ("Gimnasia de Mendoza", "GME", 1, [5115, "Club Atlético Gimnasia y Esgrima"]),
        ("Sarmiento", "SAR", 1, [3904]), ("Talleres", "TAL", 3, []), ("Tigre", "TIG", 2, []),
        ("Unión de Santa Fe", "UNI", 2, ["Unión"]), ("Vélez Sarsfield", "VEL", 3, ["Vélez"]),
    ]),
    ("BRA", "Brasileirão Série A", "Brazil", 1, 1410, 74, [
        ("Atlético Mineiro", "CAM", 4, ["Atlético-MG"]), ("Bahia", "BAH", 3, []), ("Botafogo", "BOT", 4, []),
        ("Ceará", "CEA", 2, []), ("Corinthians", "COR", 3, []), ("Cruzeiro", "CRU", 4, []),
        ("Flamengo", "FLA", 5, []), ("Fluminense", "FLU", 3, []), ("Fortaleza", "FOR", 2, [5383]),
        ("Grêmio", "GRE", 3, []), ("Internacional", "INT", 3, []), ("Juventude", "JUV", 1, []),
        ("Mirassol", "MIR", 2, []), ("Palmeiras", "PAL", 5, []), ("Red Bull Bragantino", "RBB", 3, [402]),
        ("Santos", "SAN", 3, []), ("São Paulo", "SAO", 3, []), ("Sport Recife", "SPT", 1, ["Sport"]),
        ("Vasco da Gama", "VAS", 3, ["Vasco"]), ("Vitória", "VIT", 2, []),
    ]),
    ("LP", "LigaPro", "Ecuador", 1, 2180, 67, [
        ("Aucas", "AUC", 2, []), ("Barcelona SC", "BSC", 4, []), ("Delfín", "DEL", 2, ["Delfin"]),
        ("Deportivo Cuenca", "CUE", 2, []), ("El Nacional", "NAC", 2, []), ("Emelec", "EME", 3, []),
        ("Independiente del Valle", "IDV", 4, [6864]),
        ("Liga de Quito", "LDQ", 4, ["LDU Quito", "LDU"]), ("Libertad", "LIB", 2, ["Libertad FC"]),
        ("Macará", "MAC", 2, [3916]), ("Manta", "MAN", 1, ["Manta FC"]), ("Mushuc Runa", "MUS", 2, []),
        ("Orense", "ORE", 2, []), ("Técnico Universitario", "TEC", 1, [3915]),
        ("Universidad Católica", "UCA", 3, ["U. Católica", "Univ. Católica"]), ("Vinotinto", "VIN", 1, ["Vinotinto Ecuador"]),
    ]),
    ("SB", "Serie B Ecuador", "Ecuador", 2, 2190, 62, [
        ("Imbabura", "IMB", 2, []), ("Cumbayá", "CUM", 2, ["Cumbaya"]), ("Guayaquil City", "GYC", 2, []),
        ("Chacaritas", "CHC", 1, []), ("9 de Octubre", "NOV", 1, ["Nueve de Octubre"]),
        ("Gualaceo", "GUA", 1, []), ("Independiente Juniors", "IJU", 1, [6459]),
        ("Olmedo", "OLM", 2, []), ("Leones del Norte", "LEN", 1, []), ("San Antonio", "SAN", 1, []),
    ]),
    # ── Sudamérica (temporada 2025) ──
    ("COL", "Liga BetPlay", "Colombia", 1, 1770, 69, [
        ("Atlético Nacional", "NAL", 4, []), ("Millonarios", "MIO", 4, []), ("América de Cali", "AMC", 4, []), ("Deportivo Cali", "DCA", 3, []),
        ("Junior", "JUN", 4, ["Junior Barranquilla"]), ("Independiente Santa Fe", "SFE", 3, ["Indep. Santa Fe"]), ("Independiente Medellín", "DIM", 3, ["Indep. Medellín"]),
        ("Once Caldas", "OCA", 3, []), ("Deportes Tolima", "TOL", 3, []), ("Atlético Bucaramanga", "BUC", 3, [5213]), ("Deportivo Pereira", "PER", 2, []),
        ("Águilas Doradas", "AGU", 2, [6858]), ("Fortaleza CEIF", "FOR", 2, [4304]), ("Alianza FC", "ALI", 2, [4192]), ("Boyacá Chicó", "BOY", 1, []),
        ("Deportivo Pasto", "PAS", 2, [3914]), ("Internacional de Bogotá", "IBO", 2, ["Internacional Bogotá"]), ("Llaneros", "LLA", 1, [6457]),
        ("Unión Magdalena", "UMA", 1, [6007]), ("Atlético Huila", "HUI", 1, []),
    ]),
    ("COL2", "Primera B de Colombia", "Colombia", 2, 1775, 62, [
        ("Envigado", "ENV", 3, [584]), ("Cúcuta Deportivo", "CUC", 3, [9211]), ("Deportes Quindío", "QUI", 3, [579]), ("Real Cartagena", "RCA", 2, [572]),
        ("Jaguares de Córdoba", "JAG", 2, [5045, "Jaguares Córdoba"]), ("Patriotas Boyacá", "PAT", 2, [3913, "Patriotas"]), ("Inter Palmira", "IPA", 2, [5046]),
        ("Tigres FC", "TIG", 1, [5391, "Tigres"]), ("Real Cundinamarca", "RCU", 1, [6652]), ("Boca Juniors de Cali", "BJC", 1, [6455, "Boca Juniors Cali"]),
        ("Orsomarso", "ORS", 1, [6458]), ("Barranquilla FC", "BAR", 1, [6454, "Barranquilla"]), ("Bogotá FC", "BOG", 1, [6456, "Bogotá"]),
        ("Real Santander", "RSA", 1, [7080]), ("Atlético de Cali", "ACA", 1, [6453]), ("Leones FC", "LEO", 1, [5555, "Leones"]),
    ]),
    ("CHI", "Primera División de Chile", "Chile", 1, 1670, 69, [
        ("Colo-Colo", "CCO", 4, ["Colo Colo"]), ("Universidad de Chile", "UCH", 4, []), ("Universidad Católica", "UCA", 3, ["Univ. Católica"]),
        ("Cobresal", "CBS", 2, []), ("Coquimbo Unido", "COQ", 3, ["Coquimbo"]), ("Audax Italiano", "AUD", 2, []), ("Ñublense", "NUB", 2, []),
        ("Everton de Viña", "EVE", 2, ["Everton"]), ("Huachipato", "HUA", 2, []), ("O'Higgins", "OHI", 2, []), ("Palestino", "PAL", 2, []),
        ("Unión Española", "UES", 2, []), ("Unión La Calera", "ULC", 2, ["U. La Calera"]), ("Deportes Iquique", "IQU", 1, []),
        ("Deportes La Serena", "SER", 1, ["La Serena"]), ("Deportes Limache", "LIM", 1, [9035]),
    ]),
    ("URU", "Primera División de Uruguay", "Uruguay", 1, 7590, 67, [
        ("Peñarol", "PEN", 4, []), ("Nacional", "NAC", 4, [3336]), ("Defensor Sporting", "DEF", 3, []), ("Danubio", "DAN", 2, []),
        ("Liverpool Montevideo", "LIV", 3, [3340]), ("Montevideo Wanderers", "WAN", 2, ["Wanderers"]), ("Racing Montevideo", "RAC", 2, []),
        ("Boston River", "BRI", 2, [4015]), ("Cerro Largo", "CLA", 2, []), ("Progreso", "PRO", 1, [4023]), ("Juventud", "JUV", 1, [3923]),
        ("Cerro", "CER", 1, ["CA Cerro"]), ("River Plate Montevideo", "RPM", 2, ["Atl. River Plate"]), ("Plaza Colonia", "PLA", 1, [4019]),
        ("Montevideo City Torque", "MCT", 2, [5053]), ("Miramar Misiones", "MIR", 1, [4018]),
    ]),
    ("PER", "Liga 1 de Perú", "Peru", 1, 5430, 67, [
        ("Universitario", "UNI", 4, [2201]), ("Alianza Lima", "ALI", 4, []), ("Sporting Cristal", "CRI", 4, []), ("Melgar", "MEL", 3, ["FBC Melgar"]),
        ("Cienciano", "CIE", 3, [6154]), ("ADT", "ADT", 2, [8601]), ("Cusco FC", "CUS", 2, [6137]), ("Sport Huancayo", "HUA", 2, []),
        ("Atlético Grau", "GRA", 2, []), ("Alianza Atlético", "AAT", 2, []), ("Comerciantes Unidos", "COM", 1, [4300]), ("UTC", "UTC", 1, ["Club UTC"]),
        ("Sport Boys", "SBO", 2, []), ("Ayacucho FC", "AYA", 1, [6135]), ("Los Chankas", "CHA", 1, [5223]), ("Deportivo Garcilaso", "GAR", 1, []),
        ("Alianza Universidad", "AUN", 1, [6139]), ("Juan Pablo II College", "JP2", 1, [7645]),
    ]),
    ("PAR", "Primera División de Paraguay", "Paraguay", 1, 5410, 68, [
        ("Olimpia", "OLI", 4, [2148]), ("Cerro Porteño", "CCP", 4, []), ("Libertad", "LIB", 4, [2143]), ("Guaraní", "GUA", 3, []),
        ("Nacional Asunción", "NAC", 2, ["Club Nacional"]), ("Sportivo Luqueño", "LUQ", 2, []), ("Sportivo Trinidense", "TRI", 1, ["Trinidense"]),
        ("Sportivo Ameliano", "AME", 1, [8505]), ("2 de Mayo", "DMA", 1, ["2 de Mayo (PJC)"]), ("General Caballero JLM", "GCA", 1, ["G. Caballero JLM"]),
        ("Recoleta", "REC", 1, [6699]), ("Tacuary", "TAC", 1, []),
    ]),
    ("BOL", "División Profesional de Bolivia", "Bolivia", 1, 1300, 64, [
        ("Bolívar", "BOL", 4, [338]), ("The Strongest", "STR", 3, []), ("Always Ready", "ARE", 3, [6142]), ("Jorge Wilstermann", "WIL", 2, [3906]),
        ("Blooming", "BLO", 2, []), ("Oriente Petrolero", "ORI", 2, []), ("Aurora", "AUR", 2, []), ("Guabirá", "GUA", 1, []),
        ("San José", "SJO", 2, [-1]), ("Nacional Potosí", "NPO", 2, ["Nacional Potosi"]), ("Real Tomayapo", "TOM", 1, [6484]),
        ("Universitario de Vinto", "VIN", 1, [8579]), ("GV San José", "GVS", 1, []), ("Independiente Petrolero", "IPE", 1, [4396]),
        ("Academia del Balompié Boliviano", "ABB", 1, [9266]), ("Real Oruro", "ORU", 1, []),
    ]),
    ("VEN", "Liga FUTVE", "Venezuela", 1, 7670, 65, [
        ("Caracas", "CAR", 3, []), ("Deportivo Táchira", "TAC", 3, ["Dep. Táchira"]), ("Deportivo La Guaira", "LGU", 3, []), ("Carabobo", "CAB", 2, []),
        ("Monagas", "MON", 2, []), ("Metropolitanos", "MET", 2, [4308]), ("Estudiantes de Mérida", "EME", 1, ["Estud. Mérida"]), ("Zamora", "ZAM", 1, []),
        ("Portuguesa", "POR", 1, [3926]), ("Academia Puerto Cabello", "APC", 2, [5576, "Academia PC"]), ("Zulia FC", "ZUL", 1, [3379]), ("Universidad Central", "UCV", 1, []),
        ("Anzoátegui", "ANZ", 1, [8615]), ("Mineros de Guayana", "MIN", 1, []),
    ]),
    # ── Europa (temporada 2025/26) ──
    ("BEL", "Pro League", "Belgium", 1, 1190, 72, [
        ("Club Brugge", "BRU", 4, [280]), ("Anderlecht", "AND", 4, []), ("Union Saint-Gilloise", "USG", 4, []), ("Genk", "GNK", 3, []),
        ("Gent", "GNT", 3, ["KAA Gent"]), ("Antwerp", "ANT", 3, []), ("Standard Liège", "STL", 3, []), ("Charleroi", "CHA", 2, [313]),
        ("Mechelen", "MEC", 2, []), ("OH Leuven", "OHL", 2, []), ("Westerlo", "WES", 2, [321]), ("Cercle Brugge", "CER", 2, []),
        ("Sint-Truiden", "STV", 2, ["Sint-Truidensem"]), ("Kortrijk", "KOR", 2, [294, "KV Kortrijk"]), ("Waasland-Beveren", "BEV", 2, [308, "SK Beveren"]), ("Lommel", "LOM", 1, [299, "Lommel SK"]), ("Zulte Waregem", "ZWA", 2, []), ("La Louvière", "RAL", 1, [6024]),
    ]),
    ("TUR", "Süper Lig", "Turkey", 1, 7270, 72, [
        ("Galatasaray", "GAL", 5, []), ("Fenerbahçe", "FEN", 5, []), ("Beşiktaş", "BES", 4, [3141]), ("Trabzonspor", "TRA", 3, [3207]),
        ("Başakşehir", "IBF", 3, [7058]), ("Samsunspor", "SAM", 3, [3202]), ("Göztepe", "GOZ", 2, []), ("Eyüpspor", "EYU", 2, []),
        ("Kasımpaşa", "KAS", 2, []), ("Çorum FK", "COR", 2, [3217, "Çorum Futbol Kulübü", "Çorumspor"]), ("Alanyaspor", "ALA", 2, [3132]), ("Konyaspor", "KON", 2, [3187]),
        ("Amed SK", "AMD", 2, [5610, "Amed Sportif Faaliyetler"]), ("Rizespor", "RIZ", 2, [3216]), ("Gaziantep", "GAZ", 2, []), ("Kocaelispor", "KOC", 2, [3186]),
        ("Gençlerbirliği", "GEN", 2, []), ("Erzurumspor", "ERZ", 2, [3155, "Erzurumspor Futbol Kulübü"]),
    ]),
    ("SCO", "Scottish Premiership", "Scotland", 1, 6180, 67, [
        ("Celtic", "CEL", 4, [2594]), ("Rangers", "RAN", 4, [2635]), ("Hearts", "HEA", 3, []), ("Hibernian", "HIB", 3, []),
        ("Aberdeen", "ABE", 3, [2582]), ("Motherwell", "MOT", 2, []), ("Dundee United", "DUU", 2, ["Dundee Utd"]), ("Dundee", "DUN", 2, [2602]),
        ("Kilmarnock", "KIL", 2, []), ("St Mirren", "STM", 2, ["St. Mirren"]), ("St Johnstone", "STJ", 2, [2637, "St. Johnstone"]), ("Falkirk", "FAL", 2, []),
    ]),
    ("SPL", "Saudi Pro League", "Saudi Arabia", 1, 6120, 70, [
        ("Al-Hilal", "HIL", 5, [2570]), ("Al-Nassr", "NAS", 5, [2573]), ("Al-Ittihad", "ITT", 5, [2571]), ("Al-Ahli", "AHL", 4, [2568]),
        ("Al-Qadsiah", "QAD", 4, [2574]), ("Al-Shabab", "SHA", 3, [2577]), ("Al-Ettifaq", "ETT", 3, [2569]), ("Al-Taawoun", "TAA", 3, [2578]),
        ("Al-Fateh", "FAT", 2, [2580]), ("Al-Riyadh", "RIY", 2, [2576]), ("Al-Khaleej", "KHA", 2, [4324]), ("Al-Kholood", "KHO", 2, [9475]),
        ("Abha", "ABH", 2, [2566, "Abha Club"]), ("Al-Fayha", "FAY", 2, [5483]), ("Al-Faisaly", "FAI", 2, [2572, "Al Faisaly"]), ("Al-Hazm", "HAZ", 2, [2567]),
        ("Al-Diriyah", "DIR", 1, [6852, "Al Diriyah"]), ("Neom", "NEO", 2, [7708]),
    ]),
]

# Logos de competición que son blancos (necesitan fondo oscuro): Premier League, LaLiga, Ligue 1
DARK_LOGOS = {2270, 6790, 2980, 6800}

# Nombres de estadio / capacidad de los clubes más conocidos (el resto se completa con el datapack)
STADIUM_CAPACITY = {
    "Real Madrid": 83186, "FC Barcelona": 62000, "Atlético Madrid": 70692, "Manchester United": 74310,
    "Manchester City": 53400, "Liverpool": 61276, "Arsenal": 60704, "Tottenham": 62850, "Chelsea": 40343,
    "Newcastle United": 52305, "West Ham": 62500, "Aston Villa": 42640, "Everton": 52888,
    "Bayern Munich": 75024, "Borussia Dortmund": 81365, "Inter": 75817, "AC Milan": 75817, "Juventus": 41507,
    "Napoli": 54726, "Roma": 70634, "Lazio": 70634, "PSG": 47929, "Marseille": 67394, "Lyon": 59186,
    "Benfica": 64642, "FC Porto": 50033, "Sporting CP": 50095, "Ajax": 55500, "Feyenoord": 47500, "PSV": 35000,
    "Boca Juniors": 54000, "River Plate": 85018, "Flamengo": 78838, "Palmeiras": 43713, "Corinthians": 49205,
    "Club América": 83264, "Guadalajara": 46232, "Monterrey": 53500, "Tigres UANL": 41615,
    "Barcelona SC": 57267, "Emelec": 40020, "Liga de Quito": 41575, "Independiente del Valle": 12000,
}

# Clubes de países sin liga en el juego: completan las copas continentales y mundiales.
# (nombre, código, reputación, clubId del datapack, país, confederación, media aproximada)
GUESTS = [
    # CONMEBOL
    ("Peñarol", "PEÑ", 4, 3332, "Uruguay", "CONMEBOL", 71), ("Nacional", "NAC", 4, 3336, "Uruguay", "CONMEBOL", 71),
    ("Olimpia", "OLI", 3, 2148, "Paraguay", "CONMEBOL", 69), ("Cerro Porteño", "CCP", 3, 2140, "Paraguay", "CONMEBOL", 69),
    ("Libertad", "LIB", 3, 2143, "Paraguay", "CONMEBOL", 69), ("Atlético Nacional", "ATN", 4, 574, "Colombia", "CONMEBOL", 70),
    ("Millonarios", "MIL", 3, 577, "Colombia", "CONMEBOL", 69), ("América de Cali", "AME", 3, 570, "Colombia", "CONMEBOL", 69),
    ("Junior", "JUN", 3, 573, "Colombia", "CONMEBOL", 68), ("Colo-Colo", "COL", 4, 511, "Chile", "CONMEBOL", 69),
    ("Universidad de Chile", "UCH", 3, 532, "Chile", "CONMEBOL", 68), ("Universidad Católica", "UCC", 3, 531, "Chile", "CONMEBOL", 68),
    ("Universitario", "UNI", 3, 2201, "Peru", "CONMEBOL", 67), ("Alianza Lima", "ALI", 3, 2158, "Peru", "CONMEBOL", 67),
    ("Sporting Cristal", "SCR", 3, 2194, "Peru", "CONMEBOL", 66), ("Bolívar", "BOL", 3, 338, "Bolivia", "CONMEBOL", 65),
    ("The Strongest", "TST", 2, 346, "Bolivia", "CONMEBOL", 64), ("Caracas", "CAR", 2, 3365, "Venezuela", "CONMEBOL", 63),
    # UEFA
    ("Celtic", "CEL", 4, 2594, "Scotland", "UEFA", 74), ("Rangers", "RAN", 3, 2635, "Scotland", "UEFA", 73),
    ("Galatasaray", "GAL", 4, 3163, "Turkey", "UEFA", 76), ("Fenerbahçe", "FEN", 4, 3160, "Turkey", "UEFA", 76),
    ("Beşiktaş", "BES", 3, 3141, "Turkey", "UEFA", 74), ("Club Brugge", "BRU", 4, 280, "Belgium", "UEFA", 75),
    ("Anderlecht", "AND", 3, 305, "Belgium", "UEFA", 73), ("Salzburg", "SAL", 3, 189, "Austria", "UEFA", 74),
    ("Shakhtar Donetsk", "SHA", 3, 3268, "Ukraine", "UEFA", 73), ("Dinamo Zagreb", "DIN", 3, 602, "Croatia", "UEFA", 72),
    ("Olympiacos", "OLY", 3, 1345, "Greece", "UEFA", 73), ("Slavia Praha", "SLA", 3, 688, "Czechia", "UEFA", 72),
    ("Sparta Praha", "SPA", 3, 691, "Czechia", "UEFA", 72), ("Copenhagen", "FCK", 3, 724, "Denmark", "UEFA", 72),
    ("Young Boys", "YB", 3, 3070, "Switzerland", "UEFA", 71), ("Crvena Zvezda", "CZV", 3, 2655, "Serbia", "UEFA", 72),
    # CONCACAF
    ("Seattle Sounders", "SEA", 3, 3326, "USA", "CONCACAF", 71), ("LA Galaxy", "LAG", 3, 3314, "USA", "CONCACAF", 71),
    ("Inter Miami", "MIA", 4, 6146, "USA", "CONCACAF", 73), ("Los Angeles FC", "LAF", 3, 5583, "USA", "CONCACAF", 72),
    ("Saprissa", "SAP", 2, 595, "Costa Rica", "CONCACAF", 65), ("Alajuelense", "ALA", 2, 596, "Costa Rica", "CONCACAF", 65),
    # AFC / CAF / OFC
    ("Al-Hilal", "HIL", 4, 2570, "Saudi Arabia", "AFC", 77), ("Urawa Reds", "URA", 3, 1699, "Japan", "AFC", 70),
    ("Ulsan HD", "ULS", 3, 1736, "South Korea", "AFC", 70), ("Al-Ain", "AIN", 3, 3284, "UAE", "AFC", 70),
    ("Kawasaki Frontale", "KAW", 3, 1677, "Japan", "AFC", 70),
    ("Al-Ahly", "AHL", 4, 779, "Egypt", "CAF", 72), ("Wydad", "WAC", 3, 1959, "Morocco", "CAF", 70),
    ("ES Tunis", "EST", 3, 6259, "Tunisia", "CAF", 69), ("Mamelodi Sundowns", "MSU", 3, 2809, "South Africa", "CAF", 70),
    ("Auckland City", "AUC", 1, 2025, "New Zealand", "OFC", 58),
]

CONFED = {
    "England": "UEFA", "Spain": "UEFA", "Italy": "UEFA", "Germany": "UEFA", "France": "UEFA", "Portugal": "UEFA", "Netherlands": "UEFA",
    "Argentina": "CONMEBOL", "Brazil": "CONMEBOL", "Ecuador": "CONMEBOL", "Mexico": "CONCACAF",
    "Colombia": "CONMEBOL", "Chile": "CONMEBOL", "Uruguay": "CONMEBOL", "Peru": "CONMEBOL", "Paraguay": "CONMEBOL", "Bolivia": "CONMEBOL", "Venezuela": "CONMEBOL",
    "Belgium": "UEFA", "Turkey": "UEFA", "Scotland": "UEFA", "Saudi Arabia": "AFC",
}

# ── ligas generadas desde EA FC 27 (tools/gen_fc27_leagues.py) ──
try:
    from leagues_extra import COUNTRIES_EXTRA, CONFED_EXTRA, LEAGUES_EXTRA
    for _k, _v in COUNTRIES_EXTRA.items():
        COUNTRIES.setdefault(_k, (_v[0], _v[1], _v[2], _v[3], _v[4]))
    CONFED.update({k: v for k, v in CONFED_EXTRA.items() if k not in CONFED})
    LEAGUES += LEAGUES_EXTRA
except ImportError:
    pass

# ── ligas generadas desde World Soccer Champs (tools/gen_sc_leagues.py) ──
try:
    from leagues_extra_sc import COUNTRIES_SC, CONFED_SC, LEAGUES_SC, DOMESTIC_SC
    for _k, _v in COUNTRIES_SC.items():
        COUNTRIES.setdefault(_k, _v)
    CONFED.update({k: v for k, v in CONFED_SC.items() if k not in CONFED})
    LEAGUES += LEAGUES_SC
except ImportError:
    DOMESTIC_SC = {}

# ── ligas de ascenso de Argentina desde el Megapack 2026 (tools/gen_megapack_leagues.py) ──
try:
    from leagues_extra_mp import LEAGUES_MP
    _have = {l[0] for l in LEAGUES}
    LEAGUES += [l for l in LEAGUES_MP if l[0] not in _have]
except ImportError:
    pass
