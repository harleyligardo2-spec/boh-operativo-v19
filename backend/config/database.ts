import { DatabaseSync } from 'node:sqlite';
import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';

const DB_PATH = path.join(process.cwd(), 'backend', 'data', 'database.sqlite');
let databaseInstance: DatabaseSync | null = null;

export function getDB(): DatabaseSync {
  if (databaseInstance) {
    return databaseInstance;
  }

  const isNew = !fs.existsSync(DB_PATH);

  // Ensure data directory exists
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(DB_PATH);
  databaseInstance = db;

  if (isNew) {
    console.log("Database file created, initializing schemas...");
    initSchemas(db);
    seedData(db);
  } else {
    // Just in case, ensure tables exist
    initSchemas(db);
  }

  return db;
}

function initSchemas(db: DatabaseSync) {
  // 1. Usuarios table
  db.exec(`
    CREATE TABLE IF NOT EXISTS usuarios (
      id_usuario INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre_completo TEXT NOT NULL,
      usuario_login TEXT NOT NULL UNIQUE,
      pass TEXT NOT NULL,
      pwd TEXT NOT NULL,
      rol TEXT NOT NULL,
      area TEXT,
      turno_cocinero TEXT,
      turno TEXT,
      activo INTEGER DEFAULT 1,
      perfil TEXT DEFAULT 'ESCRITURA',
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  try {
    db.exec(`ALTER TABLE usuarios ADD COLUMN perfil TEXT DEFAULT 'ESCRITURA';`);
  } catch (e) {
    // Column already exists, ignore
  }

  // 2. Configuraciones
  db.exec(`
    CREATE TABLE IF NOT EXISTS configuraciones (
      clave TEXT PRIMARY KEY,
      valor TEXT NOT NULL
    );
  `);

  // 3. Sessions
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      token TEXT NOT NULL UNIQUE,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      expires_at TIMESTAMP NOT NULL,
      FOREIGN KEY (user_id) REFERENCES usuarios(id_usuario) ON DELETE CASCADE
    );
  `);

  // 4. Bitacora
  db.exec(`
    CREATE TABLE IF NOT EXISTS bitacora (
      id_novedad INTEGER PRIMARY KEY AUTOINCREMENT,
      id_usuario INTEGER NOT NULL,
      fecha_registro TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      mensaje TEXT NOT NULL,
      FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
    );
  `);

  // 5. Insumos
  db.exec(`
    CREATE TABLE IF NOT EXISTS insumos (
      id_insumo INTEGER PRIMARY KEY AUTOINCREMENT,
      codigo_interno TEXT NOT NULL UNIQUE,
      nombre TEXT NOT NULL,
      unidad_medida TEXT NOT NULL,
      categoria TEXT NOT NULL,
      id_grupo INTEGER DEFAULT NULL,
      formato TEXT NOT NULL,
      costo_unitario REAL DEFAULT 0,
      costo_est REAL DEFAULT 0,
      stock_actual REAL DEFAULT 0,
      areas_destino TEXT,
      activo INTEGER DEFAULT 1,
      ultima_actualizacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // 6. Recetas
  db.exec(`
    CREATE TABLE IF NOT EXISTS recetas (
      id_receta INTEGER PRIMARY KEY AUTOINCREMENT,
      codigo_receta TEXT,
      servicio TEXT NOT NULL,
      categoria TEXT,
      nombre TEXT NOT NULL,
      rinde INTEGER DEFAULT 100,
      alergenos TEXT,
      temperatura TEXT,
      descripcion TEXT,
      procedimiento TEXT,
      ingredientes TEXT NOT NULL, -- JSON String
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
  try { db.exec(`ALTER TABLE recetas ADD COLUMN codigo_receta TEXT;`); } catch {}
  try { db.exec(`ALTER TABLE recetas ADD COLUMN temperatura TEXT;`); } catch {}
  try { db.exec(`ALTER TABLE recetas ADD COLUMN descripcion TEXT;`); } catch {}

  // 7a. Menu Plantilla (base semanal)
  db.exec(`
    CREATE TABLE IF NOT EXISTS menu_plantilla (
      id_plantilla INTEGER PRIMARY KEY AUTOINCREMENT,
      dia_semana INTEGER NOT NULL,
      servicio TEXT NOT NULL,
      codigo_receta TEXT,
      preparacion TEXT NOT NULL,
      categoria TEXT,
      porciones INTEGER DEFAULT 100,
      notas TEXT,
      activo INTEGER DEFAULT 1,
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
  try { db.exec(`ALTER TABLE menu_plantilla ADD COLUMN codigo_receta TEXT;`); } catch {}
  try { db.exec(`ALTER TABLE menu_plantilla ADD COLUMN porciones INTEGER DEFAULT 100;`); } catch {}

  // 7b. Menu Programado
  db.exec(`
    CREATE TABLE IF NOT EXISTS menu_programado (
      id_menu INTEGER PRIMARY KEY AUTOINCREMENT,
      fecha TEXT NOT NULL,
      servicio TEXT NOT NULL,
      preparacion TEXT NOT NULL,
      categoria TEXT,
      notas TEXT,
      creado_por INTEGER,
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (creado_por) REFERENCES usuarios(id_usuario)
    );
  `);

  // 8. Estaciones
  db.exec(`
    CREATE TABLE IF NOT EXISTS estaciones (
      id_estacion INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL UNIQUE,
      tipo TEXT CHECK(tipo IN ('cocina', 'bar', 'buffet', 'pasteleria', 'otro')) DEFAULT 'cocina',
      activo INTEGER DEFAULT 1,
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // 9. Solicitudes
  db.exec(`
    CREATE TABLE IF NOT EXISTS solicitudes (
      id_solicitud INTEGER PRIMARY KEY AUTOINCREMENT,
      radicado TEXT NOT NULL UNIQUE,
      id_cocinero INTEGER NOT NULL,
      id_estacion INTEGER,
      servicio TEXT NOT NULL,
      area_solicitante TEXT NOT NULL,
      turno_cocinero TEXT NOT NULL,
      hora_solicitud TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      fecha_solicitud TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      fecha_aprobacion TIMESTAMP,
      fecha_despacho TIMESTAMP,
      fecha_servicio TEXT,
      id_ctrl_cocina INTEGER,
      aprobado_por INTEGER,
      despachado_por INTEGER,
      hora_aceptacion TIMESTAMP NULL,
      hora_proceso TIMESTAMP NULL,
      hora_despacho TIMESTAMP NULL,
      hora_confirmacion TIMESTAMP NULL,
      estado TEXT DEFAULT 'PENDIENTE',
      origen_requisicion TEXT,
      comentarios_novedad TEXT,
      FOREIGN KEY (id_cocinero) REFERENCES usuarios(id_usuario),
      FOREIGN KEY (id_ctrl_cocina) REFERENCES usuarios(id_usuario),
      FOREIGN KEY (id_estacion) REFERENCES estaciones(id_estacion)
    );
  `);

  try { db.exec(`ALTER TABLE solicitudes ADD COLUMN fecha_servicio TEXT;`); } catch {}
  try { db.exec(`ALTER TABLE solicitudes ADD COLUMN origen_requisicion TEXT;`); } catch {}

  // 10. Detalle Solicitud
  db.exec(`
    CREATE TABLE IF NOT EXISTS detalle_solicitud (
      id_detalle INTEGER PRIMARY KEY AUTOINCREMENT,
      id_solicitud INTEGER NOT NULL,
      id_insumo INTEGER NOT NULL,
      cantidad_solicitada REAL NOT NULL,
      pre_servicio REAL DEFAULT 0,
      cantidad_despachada REAL,
      origen_tipo TEXT,
      origen_receta TEXT,
      id_menu INTEGER,
      FOREIGN KEY (id_solicitud) REFERENCES solicitudes(id_solicitud) ON DELETE CASCADE,
      FOREIGN KEY (id_insumo) REFERENCES insumos(id_insumo),
      FOREIGN KEY (id_menu) REFERENCES menu_programado(id_menu)
    );
  `);

  try { db.exec(`ALTER TABLE detalle_solicitud ADD COLUMN pre_servicio REAL DEFAULT 0;`); } catch {}
  try { db.exec(`ALTER TABLE detalle_solicitud ADD COLUMN origen_tipo TEXT;`); } catch {}
  try { db.exec(`ALTER TABLE detalle_solicitud ADD COLUMN origen_receta TEXT;`); } catch {}
  try { db.exec(`ALTER TABLE detalle_solicitud ADD COLUMN id_menu INTEGER;`); } catch {}

  // 11. Formularios Historial
  db.exec(`
    CREATE TABLE IF NOT EXISTS formularios_historial (
      id_form INTEGER PRIMARY KEY AUTOINCREMENT,
      tipo_form TEXT NOT NULL,
      fecha_registro TEXT DEFAULT (date('now')),
      id_usuario INTEGER,
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
    );
  `);

  // 12. Detalle Formularios
  db.exec(`
    CREATE TABLE IF NOT EXISTS detalle_formularios (
      id_det INTEGER PRIMARY KEY AUTOINCREMENT,
      id_detalle INTEGER,
      id_form INTEGER NOT NULL,
      id_insumo INTEGER NOT NULL,
      toma_fisica REAL DEFAULT 0,
      pedido REAL DEFAULT 0,
      FOREIGN KEY (id_form) REFERENCES formularios_historial(id_form) ON DELETE CASCADE,
      FOREIGN KEY (id_insumo) REFERENCES insumos(id_insumo)
    );
  `);

  // 13. Staging Excel Insumos
  db.exec(`
    CREATE TABLE IF NOT EXISTS stg_insumos_excel (
      id_stg INTEGER PRIMARY KEY AUTOINCREMENT,
      lote TEXT NOT NULL,
      fuente_archivo TEXT,
      codigo_interno TEXT,
      nombre TEXT NOT NULL,
      unidad_medida TEXT,
      categoria TEXT,
      formato TEXT,
      areas_destino TEXT,
      costo_unitario REAL,
      cargado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // 14. Grupos Insumos
  db.exec(`
    CREATE TABLE IF NOT EXISTS grupos_insumos (
      id_grupo INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL UNIQUE,
      descripcion TEXT,
      activo INTEGER DEFAULT 1,
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // 15. Turnos
  db.exec(`
    CREATE TABLE IF NOT EXISTS turnos (
      id_turno INTEGER PRIMARY KEY AUTOINCREMENT,
      fecha TEXT NOT NULL,
      id_usuario INTEGER,
      nombre_colaborador TEXT NOT NULL,
      cargo TEXT,
      area TEXT,
      turno TEXT,
      hora_inicio TEXT,
      hora_fin TEXT,
      observaciones TEXT,
      origen_archivo TEXT,
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
    );
  `);

  // 16. Proveedores
  db.exec(`
    CREATE TABLE IF NOT EXISTS proveedores (
      id_proveedor INTEGER PRIMARY KEY AUTOINCREMENT,
      nit TEXT NOT NULL UNIQUE,
      nombre TEXT NOT NULL,
      contacto TEXT,
      telefono TEXT,
      email TEXT,
      direccion TEXT,
      activo INTEGER DEFAULT 1,
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // 17. Solicitudes de Compras
  db.exec(`
    CREATE TABLE IF NOT EXISTS solicitudes_compras (
      id_solicitud_compra INTEGER PRIMARY KEY AUTOINCREMENT,
      radicado TEXT NOT NULL UNIQUE,
      id_usuario INTEGER NOT NULL,
      estado TEXT DEFAULT 'PENDIENTE',
      observaciones TEXT,
      proveedor TEXT DEFAULT NULL,
      fecha_solicitud TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      fecha_aprobacion TIMESTAMP NULL,
      fecha_cotizacion TIMESTAMP NULL,
      fecha_compra TIMESTAMP NULL,
      fecha_entrega TIMESTAMP NULL,
      aprobado_por INTEGER DEFAULT NULL,
      cotizado_por INTEGER DEFAULT NULL,
      comprado_por INTEGER DEFAULT NULL,
      entregado_por INTEGER DEFAULT NULL,
      datos_extra TEXT,
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario),
      FOREIGN KEY (aprobado_por) REFERENCES usuarios(id_usuario),
      FOREIGN KEY (cotizado_por) REFERENCES usuarios(id_usuario),
      FOREIGN KEY (comprado_por) REFERENCES usuarios(id_usuario),
      FOREIGN KEY (entregado_por) REFERENCES usuarios(id_usuario)
    );
  `);

  // 18. Detalle Solicitud de Compra
  db.exec(`
    CREATE TABLE IF NOT EXISTS detalle_solicitud_compra (
      id_detalle_compra INTEGER PRIMARY KEY AUTOINCREMENT,
      id_solicitud_compra INTEGER NOT NULL,
      id_insumo INTEGER NOT NULL,
      cantidad_solicitada REAL NOT NULL,
      cantidad_cotizada REAL,
      text_cotizacion TEXT,
      cantidad_comprada REAL,
      costo_unitario REAL DEFAULT 0,
      FOREIGN KEY (id_solicitud_compra) REFERENCES solicitudes_compras(id_solicitud_compra) ON DELETE CASCADE,
      FOREIGN KEY (id_insumo) REFERENCES insumos(id_insumo)
    );
  `);

  // 19. Compras Ordenes
  db.exec(`
    CREATE TABLE IF NOT EXISTS compras_ordenes (
      id_orden INTEGER PRIMARY KEY AUTOINCREMENT,
      numero_orden TEXT NOT NULL UNIQUE,
      id_proveedor INTEGER NOT NULL,
      id_usuario INTEGER NOT NULL,
      estado TEXT DEFAULT 'PENDIENTE',
      total REAL DEFAULT 0,
      fecha_orden TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      fecha_entrega_esperada TEXT,
      observaciones TEXT,
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (id_proveedor) REFERENCES proveedores(id_proveedor),
      FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
    );
  `);

  // 20. Compras Detalle
  db.exec(`
    CREATE TABLE IF NOT EXISTS compras_detalle (
      id_detalle INTEGER PRIMARY KEY AUTOINCREMENT,
      id_orden INTEGER NOT NULL,
      id_insumo INTEGER NOT NULL,
      cantidad REAL NOT NULL,
      costo_unitario REAL DEFAULT 0,
      subtotal REAL DEFAULT 0,
      FOREIGN KEY (id_orden) REFERENCES compras_ordenes(id_orden) ON DELETE CASCADE,
      FOREIGN KEY (id_insumo) REFERENCES insumos(id_insumo)
    );
  `);

  // 21. Compras Entradas
  db.exec(`
    CREATE TABLE IF NOT EXISTS compras_entradas (
      id_entrada INTEGER PRIMARY KEY AUTOINCREMENT,
      id_orden INTEGER NOT NULL,
      numero_entrada TEXT NOT NULL UNIQUE,
      id_usuario INTEGER NOT NULL,
      fecha_entrada TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      observaciones TEXT,
      FOREIGN KEY (id_orden) REFERENCES compras_ordenes(id_orden),
      FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
    );
  `);

  // 22. Kardex Movimientos
  db.exec(`
    CREATE TABLE IF NOT EXISTS kardex_movimientos (
      id_kardex INTEGER PRIMARY KEY AUTOINCREMENT,
      id_insumo INTEGER NOT NULL,
      tipo_movimiento TEXT NOT NULL,
      cantidad REAL NOT NULL,
      stock_resultante REAL NOT NULL,
      referencia TEXT,
      id_usuario INTEGER,
      fecha_movimiento TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      detalles TEXT,
      FOREIGN KEY (id_insumo) REFERENCES insumos(id_insumo),
      FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
    );
  `);

  // 23. Caja Menor Movimientos
  db.exec(`
    CREATE TABLE IF NOT EXISTS caja_menor_movimientos (
      id_movimiento INTEGER PRIMARY KEY AUTOINCREMENT,
      tipo TEXT NOT NULL,
      descripcion TEXT NOT NULL,
      monto REAL NOT NULL,
      id_usuario INTEGER NOT NULL,
      fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      comprobante TEXT,
      FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
    );
  `);

  // 24. FAYB06 Recibidos
  db.exec(`
    CREATE TABLE IF NOT EXISTS fayb06_recibidos (
      id_recibido INTEGER PRIMARY KEY AUTOINCREMENT,
      id_form INTEGER,
      producto TEXT NOT NULL,
      proveedor TEXT,
      cantidad_recibida REAL NOT NULL,
      unidad TEXT,
      lote TEXT,
      fecha_vencimiento TEXT,
      temperatura REAL,
      calidad_ok INTEGER DEFAULT 1,
      observaciones TEXT,
      id_usuario INTEGER NOT NULL,
      fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
    );
  `);

  // 25. Activos F&B
  db.exec(`
    CREATE TABLE IF NOT EXISTS activos_fb (
      id_activo INTEGER PRIMARY KEY AUTOINCREMENT,
      codigo_interno TEXT NOT NULL UNIQUE,
      nombre TEXT NOT NULL,
      marca TEXT,
      modelo TEXT,
      numero_serie TEXT,
      ubicacion TEXT,
      estacion_id INTEGER,
      fecha_activacion TEXT,
      estado TEXT DEFAULT 'OPERATIVO',
      foto_url TEXT,
      descripcion TEXT,
      activo INTEGER DEFAULT 1,
      creado_por INTEGER,
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      foto_data TEXT,
      FOREIGN KEY (estacion_id) REFERENCES estaciones(id_estacion) ON DELETE SET NULL,
      FOREIGN KEY (creado_por) REFERENCES usuarios(id_usuario)
    );
  `);

  // 26. Activos Intervenciones
  db.exec(`
    CREATE TABLE IF NOT EXISTS activos_intervenciones (
      id_intervencion INTEGER PRIMARY KEY AUTOINCREMENT,
      id_activo INTEGER NOT NULL,
      tipo_intervencion TEXT NOT NULL,
      descripcion TEXT NOT NULL,
      fecha_intervencion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      responsable TEXT,
      estado_equipo TEXT DEFAULT 'OPERATIVO',
      costo REAL DEFAULT 0,
      observaciones TEXT,
      FOREIGN KEY (id_activo) REFERENCES activos_fb(id_activo) ON DELETE CASCADE
    );
  `);

  // 27. Cierres Mensuales
  db.exec(`
    CREATE TABLE IF NOT EXISTS cierres_mensuales (
      id_cierre INTEGER PRIMARY KEY AUTOINCREMENT,
      mes_anio TEXT NOT NULL UNIQUE,
      fecha_cierre TEXT NOT NULL,
      id_usuario INTEGER NOT NULL,
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
    );
  `);

  // 28. Ventas Cotizaciones
  db.exec(`
    CREATE TABLE IF NOT EXISTS ventas_cotizaciones (
      id_cotizacion INTEGER PRIMARY KEY AUTOINCREMENT,
      cliente TEXT NOT NULL,
      evento TEXT,
      pax INTEGER DEFAULT 0,
      fecha_evento TEXT,
      total REAL DEFAULT 0,
      id_usuario INTEGER NOT NULL,
      estado TEXT DEFAULT 'COTIZADO',
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
    );
  `);

  // 29. Ventas Detalle
  db.exec(`
    CREATE TABLE IF NOT EXISTS ventas_detalle (
      id_detalle INTEGER PRIMARY KEY AUTOINCREMENT,
      id_cotizacion INTEGER NOT NULL,
      descripcion TEXT NOT NULL,
      cantidad INTEGER DEFAULT 1,
      precio_unitario REAL DEFAULT 0,
      subtotal REAL DEFAULT 0,
      FOREIGN KEY (id_cotizacion) REFERENCES ventas_cotizaciones(id_cotizacion) ON DELETE CASCADE
    );
  `);

  // 30. Ventas Perdidas
  db.exec(`
    CREATE TABLE IF NOT EXISTS ventas_perdidas (
      id_perdida INTEGER PRIMARY KEY AUTOINCREMENT,
      id_insumo INTEGER NOT NULL,
      cantidad REAL NOT NULL,
      fecha TEXT NOT NULL,
      motivo TEXT,
      id_usuario INTEGER,
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (id_insumo) REFERENCES insumos(id_insumo),
      FOREIGN KEY (id_usuario) REFERENCES usuarios(id_usuario)
    );
  `);

  // 31. Roles y Permisos Table
  db.exec(`
    CREATE TABLE IF NOT EXISTS roles_permisos (
      id_rol INTEGER PRIMARY KEY AUTOINCREMENT,
      nombre TEXT NOT NULL UNIQUE,
      modulos_visibles TEXT NOT NULL,
      modulos_editables TEXT NOT NULL,
      acciones TEXT NOT NULL,
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);
}

function seedData(db: DatabaseSync) {
  console.log("Seeding initial lookup tables...");

  // Seed default roles and permissions
  const insertRol = db.prepare(`
    INSERT OR IGNORE INTO roles_permisos (nombre, modulos_visibles, modulos_editables, acciones)
    VALUES (?, ?, ?, ?)
  `);

  insertRol.run(
    'admin',
    JSON.stringify(["vDashboard", "vRecetario", "vSolicitudes", "vMenuSemanal", "vZeusConsole", "vAdminCatalogo", "vInventario", "vBodegaTablero", "vActivosFB", "vAdminDB", "vAdminConfig"]),
    JSON.stringify(["vDashboard", "vRecetario", "vSolicitudes", "vMenuSemanal", "vZeusConsole", "vAdminCatalogo", "vInventario", "vBodegaTablero", "vActivosFB", "vAdminDB", "vAdminConfig"]),
    JSON.stringify(["eliminar_usuarios", "modificar_precios", "autorizar_compras", "aprobar_pedidos", "realizar_cierre"])
  );

  insertRol.run(
    'control_cocina',
    JSON.stringify(["vBodegaTablero", "vMenuDiaReadonly", "vZeusConsole", "vInventario", "vSolicitudes", "vBodegaHist"]),
    JSON.stringify(["vBodegaTablero", "vInventario", "vSolicitudes"]),
    JSON.stringify(["aprobar_pedidos", "autorizar_compras"])
  );

  insertRol.run(
    'cocinero',
    JSON.stringify(["vSolicitudes", "vMenuDiaReadonly"]),
    JSON.stringify(["vReqNueva", "vReqMis"]),
    JSON.stringify([])
  );

  // Seed default users
  const adminPwdHash = bcrypt.hashSync('admin123', 10);
  const cocinaPwdHash = bcrypt.hashSync('cocina123', 10);
  const bodegaPwdHash = bcrypt.hashSync('bodega123', 10);

  const insertUser = db.prepare(`
    INSERT OR IGNORE INTO usuarios (nombre_completo, usuario_login, pass, pwd, rol, area, turno_cocinero, activo)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1)
  `);
  insertUser.run('Administrador del Sistema', 'admin', adminPwdHash, adminPwdHash, 'admin', 'General', 'N/A');
  insertUser.run('Cocinero Solicitante', 'cocina', cocinaPwdHash, cocinaPwdHash, 'cocinero', 'General', 'N/A');
  insertUser.run('Bodeguero Control', 'bodega', bodegaPwdHash, bodegaPwdHash, 'control_cocina', 'Bodega General', 'N/A');

  // Seed grupos_insumos
  const grupos = [
    [1, 'CARNES ROJAS'], [2, 'CARNES BLANCAS'], [3, 'CARNES FRIAS'],
    [4, 'MARISCOS'], [5, 'FRUTAS'], [6, 'LACTEOS'], [7, 'TUBERCULOS'],
    [8, 'ENLATADOS'], [9, 'ENCURTIDOS'], [10, 'PANES']
  ];
  const insertGrupo = db.prepare(`
    INSERT OR IGNORE INTO grupos_insumos (id_grupo, nombre, activo) VALUES (?, ?, 1)
  `);
  for (const [id, label] of grupos) {
    insertGrupo.run(id, label);
  }

  // Seed estaciones
  const estaciones = [
    ['COCINA PRINCIPAL', 'cocina'], ['COCINA FRIA', 'cocina'],
    ['COCINA LE PLACE', 'cocina'], ['PANADERIA', 'pasteleria'],
    ['PASTELERIA', 'pasteleria'], ['BAR', 'bar'], ['BUFFET', 'buffet']
  ];
  const insertEstacion = db.prepare(`
    INSERT OR IGNORE INTO estaciones (nombre, tipo, activo) VALUES (?, ?, 1)
  `);
  for (const [nombre, tipo] of estaciones) {
    insertEstacion.run(nombre, tipo);
  }

  // Seed standard configuraciones
  const insertConfig = db.prepare(`
    INSERT OR IGNORE INTO configuraciones (clave, valor) VALUES (?, ?)
  `);
  insertConfig.run(
    'bodegas_estaciones',
    '["COCINA PRINCIPAL","COCINA FRIA","COCINA LE PLACE","PANADERIA","PASTELERIA","BAR","BUFFET"]'
  );
  insertConfig.run(
    'pax_historico',
    JSON.stringify([
      { fecha: "2026-06-15", de: 240, al: 180, ce: 190, ev: 45 },
      { fecha: "2026-06-16", de: 250, al: 175, ce: 200, ev: 50 },
      { fecha: "2026-06-17", de: 235, al: 185, ce: 195, ev: 30 },
      { fecha: "2026-06-18", de: 245, al: 190, ce: 210, ev: 60 },
      { fecha: "2026-06-19", de: 260, al: 210, ce: 220, ev: 80 },
      { fecha: "2026-06-20", de: 280, al: 230, ce: 240, ev: 110 },
      { fecha: "2026-06-21", de: 290, al: 240, ce: 255, ev: 130 }
    ])
  );

  // Seed assets / products from seed_products.json
  const seedFile = path.join(process.cwd(), 'raw_extracted', 'seed_products.json');
  if (fs.existsSync(seedFile)) {
    console.log("Loading seed_products.json into database...");
    const rawSeed = fs.readFileSync(seedFile, 'utf-8');
    try {
      const products = JSON.parse(rawSeed);
      const insertInsumo = db.prepare(`
        INSERT OR IGNORE INTO insumos (
          id_insumo, codigo_interno, nombre, unidad_medida, categoria, 
          id_grupo, formato, costo_unitario, costo_est, stock_actual, areas_destino, activo
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      
      let seededCount = 0;
      for (const p of products) {
        const id_grupo_parsed = p.id_grupo ? parseInt(p.id_grupo) : null;
        const active_parsed = p.activo ? 1 : 0;
        insertInsumo.run(
          p.id_insumo,
          p.codigo_interno || '',
          p.nombre || '',
          p.unidad_medida || 'UNIDAD',
          p.categoria || 'OTROS',
          id_grupo_parsed,
          p.formato || 'FAYB',
          p.costo_unitario || 0,
          p.costo_est || 0,
          p.stock_actual || 0,
          p.areas_destino || '',
          active_parsed
        );
        seededCount++;
      }
      console.log(`Seeded ${seededCount} insumos successfully!`);
    } catch (err: any) {
      console.error("Error parsing seed_products.json:", err.message);
    }
  } else {
    console.log("No seed_products.json found to load.");
  }
}
