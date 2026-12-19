import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'

// src/ imports drop the .ts extension (Vite resolves them); teach Node to do the same.
register('data:text/javascript,' + encodeURIComponent(`
export async function resolve(s, c, next) {
  if (/^\\.\\.?\\//.test(s) && !/\\.[a-z]+$/i.test(s)) { try { return await next(s + '.ts', c) } catch {} }
  return next(s, c)
}`))
const { sliderNumber } = await import('../src/ui/controls.ts')

test('numeric slider edits commit once, cancel safely and survive panel sync', () => {
  class Input extends EventTarget {
    setAttribute(k, v) { this[k] = v }
    get valueAsNumber() { return this.value === '' ? NaN : Number(this.value) }
    blur() { this.dispatchEvent(new Event('blur')) }
  }
  globalThis.Node = Input
  globalThis.document = { createElement: () => new Input() }
  try {
    let value = 2
    const commits = []
    const { input, sync } = sliderNumber('Angle', () => value, v => commits.push(value = v), { min: -10, max: 10, step: 0.1 })
    const type = text => { input.value = text; input.dispatchEvent(new Event('input')) }
    const press = key => input.dispatchEvent(Object.assign(new Event('keydown'), { key }))
    type('-3.5')
    sync()
    assert.equal(input.value, '-3.5')
    press('Enter')
    type('7')
    press('Escape')
    assert.equal(input.value, '-3.5')
    type('')
    input.blur()
    assert.equal(input.value, '-3.5')
    type('20')
    input.blur()
    assert.deepEqual(commits, [-3.5, 10])
    value = 4
    sync()
    assert.equal(input.value, '4')
  } finally {
    delete globalThis.document
    delete globalThis.Node
  }
})
