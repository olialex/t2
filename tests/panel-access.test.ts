import { test } from 'node:test';
import assert from 'node:assert/strict';
import { homeFor, isActiveTenant, navFor, safeNext, sectionOf, staffMayOpen } from '../src/lib/panel/access.ts';

test('sectionOf: saca la sección de la URL', () => {
  assert.equal(sectionOf('/panel/demo/pedidos/ABC', 'demo'), 'pedidos');
  assert.equal(sectionOf('/panel/demo', 'demo'), '');
  assert.equal(sectionOf('/panel/demo2/pedidos', 'demo'), '');
});

test('staff solo abre pedidos e inventario', () => {
  assert.equal(staffMayOpen('/panel/demo/pedidos', 'demo'), true);
  assert.equal(staffMayOpen('/panel/demo/pedidos/X1', 'demo'), true);
  assert.equal(staffMayOpen('/panel/demo/inventario', 'demo'), true);
  assert.equal(staffMayOpen('/panel/demo', 'demo'), false);
  assert.equal(staffMayOpen('/panel/demo/ajustes', 'demo'), false);
  assert.equal(staffMayOpen('/panel/demo/pedidosx', 'demo'), false);
});

test('safeNext: solo páginas del panel, nunca sitios externos', () => {
  assert.equal(safeNext('/panel/demo/pedidos?estado=paid'), '/panel/demo/pedidos?estado=paid');
  for (const bad of ['https://malo.com', '//malo.com', '/panel//malo.com', '/panel/demo/../x', '/login', 'javascript:alert(1)', '', null, 5]) {
    assert.equal(safeNext(bad), '', String(bad));
  }
});

test('menú por rol: lo que no puedes usar no se muestra', () => {
  const ids = (r: 'admin' | 'staff' | 'superadmin') => navFor(r, 'demo', ['inicio', 'pedidos', 'productos', 'inventario', 'apariencia', 'ajustes', 'asistente']).map((i) => i.id);
  assert.deepEqual(ids('staff'), ['pedidos', 'inventario']);
  assert.ok(!ids('admin').includes('apariencia'));
  assert.ok(ids('superadmin').includes('apariencia'));
  assert.deepEqual(navFor('admin', 'demo').map((i) => i.id), ['inicio', 'pedidos', 'productos', 'ajustes', 'asistente']); // solo lo ya construido
  assert.deepEqual(navFor('staff', 'demo').map((i) => i.id), ['pedidos', 'inventario']);
  assert.equal(navFor('admin', 'demo')[0]!.href, '/panel/demo');
});

test('inicio según rol y estado de la tienda', () => {
  assert.equal(homeFor('staff', 'demo'), '/panel/demo/pedidos');
  assert.equal(homeFor('admin', 'demo'), '/panel/demo');
  assert.equal(isActiveTenant({ status: 'active' }), true);
  assert.equal(isActiveTenant({ status: 'suspended' }), false);
  assert.equal(isActiveTenant(null), false);
});
