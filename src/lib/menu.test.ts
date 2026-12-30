import { describe, expect, it } from 'vitest'
import { availableModules } from './menu'

describe('menu', () => {
  it('menyembunyikan menu yang belum bisa dipakai', () => {
    const keys = availableModules.flatMap((module) => module.tiles.map((tile) => tile.key))
    for (const key of ['gl.budget', 'gl.period', 'company.branch', 'fa.disposal']) expect(keys).not.toContain(key)
    expect(keys).toContain('cash.reconcile')
  })
  it('tidak menyisakan modul kosong', () => {
    for (const module of availableModules) expect(module.tiles.length).toBeGreaterThan(0)
  })
})
