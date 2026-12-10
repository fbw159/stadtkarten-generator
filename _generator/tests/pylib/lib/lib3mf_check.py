# -*- coding: utf-8 -*-
"""Gegenprobe mit der offiziellen 3MF-Referenzbibliothek lib3mf (nicht-strikt,
weil Bambu Studio eigene Metadaten-Namen verwendet, die der Standard nicht kennt)."""
import sys

def check(path, verbose=True):
    from lib3mf import get_wrapper
    w = get_wrapper()
    m = w.CreateModel()
    r = m.QueryReader("3mf")
    r.SetStrictModeActive(False)
    r.ReadFromFile(path)
    warn = [r.GetWarning(i) for i in range(r.GetWarningCount())]
    it = m.GetBuildItems(); items = 0; ok = True; comps = 0
    while it.MoveNext():
        items += 1
        obj = it.GetCurrent().GetObjectResource()
        if obj.IsComponentsObject():
            comps += 1
    mo = m.GetMeshObjects(); meshes = 0; tris = 0
    while mo.MoveNext():
        me = mo.GetCurrentMeshObject(); meshes += 1; tris += me.GetTriangleCount()
        ok &= me.IsManifoldAndOriented()
    if verbose:
        print(f"lib3mf: {path.split('/')[-1]}: build-items={items} meshes={meshes} tris={tris} "
              f"komponenten-objekte={comps} netze_ok={ok} warnungen={len(warn)}")
        for x in warn[:10]:
            print("   ", x)
    return ok, warn, items, meshes

if __name__ == "__main__":
    for p in sys.argv[1:]:
        check(p)
