#!/usr/bin/env python3
"""Turns the outline files on disk into CSV on stdout, one row per shape, geometry as GeoJSON text.

Run with `python3 -I`. Standard library only. The input files are read as data (zip + JSON) and
never modified.

  shapes.py cod_ab <cod_ab geojson zip> <1|2|3>   -> adm_level,pcode,name,parent_pcode,area_sqkm,center_lat,center_lon,valid_on,geometry
  shapes.py engine <work_location_shapes.json>    -> area_id,geometry

Coordinates are rounded to 6 decimals (about 0.1 m). Rounding happens here, before anything is
loaded, so that a vertex shared by two neighbouring outlines stays identical in both.
"""
import csv
import json
import sys
import zipfile

DECIMALS = 6


def round_coords(node):
    if isinstance(node, (int, float)):
        return round(float(node), DECIMALS)
    if node and isinstance(node[0], (int, float)):
        # a position: keep lon, lat only (drop any z)
        return [round(float(node[0]), DECIMALS), round(float(node[1]), DECIMALS)]
    return [round_coords(child) for child in node]


def geojson_text(geom_type, coordinates):
    return json.dumps({"type": geom_type, "coordinates": round_coords(coordinates)}, separators=(",", ":"))


def cod_ab(zip_path, level):
    out = csv.writer(sys.stdout, lineterminator="\n")
    out.writerow(["adm_level", "pcode", "name", "parent_pcode", "area_sqkm", "center_lat", "center_lon", "valid_on", "geometry"])
    with zipfile.ZipFile(zip_path) as archive:
        with archive.open(f"bgd_admin{level}.geojson") as handle:
            collection = json.load(handle)
    for feature in collection["features"]:
        props = feature["properties"]
        geom = feature["geometry"]
        if geom is None or geom["type"] not in ("Polygon", "MultiPolygon"):
            continue
        out.writerow([
            level,
            props[f"adm{level}_pcode"],
            props[f"adm{level}_name"],
            props[f"adm{level - 1}_pcode"],
            props.get("area_sqkm"),
            props.get("center_lat"),
            props.get("center_lon"),
            props.get("valid_on"),
            geojson_text(geom["type"], geom["coordinates"]),
        ])


def engine(json_path):
    out = csv.writer(sys.stdout, lineterminator="\n")
    out.writerow(["area_id", "geometry"])
    with open(json_path, encoding="utf-8") as handle:
        doc = json.load(handle)
    # Each value is a list of polygons, each polygon a list of rings: exactly MultiPolygon coordinates.
    for area_id, polygons in doc["shapes"].items():
        out.writerow([area_id, geojson_text("MultiPolygon", polygons)])


def main(argv):
    if len(argv) == 4 and argv[1] == "cod_ab" and argv[3] in ("1", "2", "3"):
        cod_ab(argv[2], int(argv[3]))
    elif len(argv) == 3 and argv[1] == "engine":
        engine(argv[2])
    else:
        sys.stderr.write(__doc__)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
