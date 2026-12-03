import io
from datetime import datetime

from fastapi import FastAPI
from httpx import AsyncClient
from openpyxl import Workbook

from app.clock import FixedClock

from .conftest import JEFE, VIEWER, Kiosk, add_employee, login


async def _admin(client: AsyncClient) -> None:
    assert (await login(client, JEFE["username"], JEFE["password"])).status_code == 200


async def test_alta_edicion_baja_y_reactivacion(client: AsyncClient) -> None:
    await _admin(client)
    r = await client.post("/api/employees", json={"employee_number": "00450", "full_name": "  Ana   López ",
                                                  "department": "Calidad"})
    assert r.status_code == 201, r.text
    emp = r.json()
    assert (emp["employee_number"], emp["full_name"], emp["status"]) == ("450", "Ana López", "ACTIVE")

    r = await client.put(f"/api/employees/{emp['id']}",
                         json={"employee_number": "450", "full_name": "Ana López Ruiz", "department": "Almacén"})
    assert r.status_code == 200 and r.json()["department"] == "Almacén"

    r = await client.post(f"/api/employees/{emp['id']}/deactivate")
    assert r.json()["status"] == "INACTIVE"
    r = await client.post(f"/api/employees/{emp['id']}/activate")
    assert r.json()["status"] == "ACTIVE"
    assert (await client.post("/api/employees/999999/deactivate")).status_code == 404


async def test_alta_duplicada_devuelve_campo(client: AsyncClient, app: FastAPI) -> None:
    await add_employee(app, "450")
    await _admin(client)
    r = await client.post("/api/employees", json={"employee_number": "450", "full_name": "X", "department": "Y"})
    assert r.status_code == 422
    assert r.json() == {"detail": "Ya existe un empleado con ese número.", "field": "employee_number"}


async def test_verificacion_de_numero_en_tiempo_real(client: AsyncClient, app: FastAPI) -> None:
    emp_id = await add_employee(app, "450")
    await _admin(client)
    ok = (await client.get("/api/employees/check-number", params={"number": "0451"})).json()
    assert ok == {"available": True, "normalized": "451", "message": None}
    taken = (await client.get("/api/employees/check-number", params={"number": "450"})).json()
    assert taken["available"] is False and "Ya existe" in taken["message"]
    mine = (await client.get("/api/employees/check-number", params={"number": "450", "exclude_id": emp_id})).json()
    assert mine["available"] is True
    visitor = (await client.get("/api/employees/check-number", params={"number": "9999"})).json()
    assert visitor["available"] is False and "visitantes" in visitor["message"]
    bad = (await client.get("/api/employees/check-number", params={"number": "12a"})).json()
    assert bad["available"] is False


async def test_busqueda_filtros_y_orden(client: AsyncClient, app: FastAPI) -> None:
    await add_employee(app, "100", "Carlos Ruiz", "Calidad")
    await add_employee(app, "99", "Beatriz Soto", "Producción")
    await add_employee(app, "1001", "Ana Díaz", "Calidad", status="INACTIVE")
    await _admin(client)

    allrows = (await client.get("/api/employees")).json()
    assert [e["employee_number"] for e in allrows["items"]] == ["99", "100", "1001"]
    assert allrows["total"] == 3

    by_num = (await client.get("/api/employees", params={"q": "10"})).json()
    assert {e["employee_number"] for e in by_num["items"]} == {"100", "1001"}
    by_name = (await client.get("/api/employees", params={"q": "soto"})).json()
    assert [e["employee_number"] for e in by_name["items"]] == ["99"]
    like = (await client.get("/api/employees", params={"q": "%"})).json()
    assert like["total"] == 0  # el comodín se busca literal

    calidad = (await client.get("/api/employees", params={"department": "Calidad", "status": "ACTIVE"})).json()
    assert [e["employee_number"] for e in calidad["items"]] == ["100"]

    page = (await client.get("/api/employees", params={"limit": 2, "offset": 2})).json()
    assert [e["employee_number"] for e in page["items"]] == ["1001"] and page["total"] == 3

    assert (await client.get("/api/departments")).json() == ["Calidad", "Producción"]


async def test_viewer_no_administra_empleados(client: AsyncClient) -> None:
    await login(client, VIEWER["username"], VIEWER["password"])
    assert (await client.get("/api/employees")).status_code == 403
    r = await client.post("/api/employees", json={"employee_number": "1", "full_name": "X", "department": "Y"})
    assert r.status_code == 403
    assert (await client.get("/api/departments")).status_code == 200  # filtro de Registros


# --- importación --------------------------------------------------------------


def _xlsx(rows: list[list[object]]) -> bytes:
    wb = Workbook()
    ws = wb.active
    assert ws is not None
    for row in rows:
        ws.append(row)
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


async def _preview(client: AsyncClient, name: str, data: bytes) -> dict:
    r = await client.post("/api/employees/import/preview", files={"file": (name, data)})
    assert r.status_code == 200, r.text
    return r.json()


async def test_vista_previa_csv_clasifica_filas(client: AsyncClient, app: FastAPI) -> None:
    await add_employee(app, "10", "Uno Igual", "Calidad")
    await add_employee(app, "11", "Dos Viejo", "Calidad")
    await _admin(client)
    csv_text = (
        "Número;Nombre;Departamento\n"
        "10;Uno Igual;Calidad\n"          # sin cambios
        "011;Dos Nuevo;Almacén\n"         # actualizar (ceros a la izquierda)
        "12;Tres;Producción\n"            # nuevo
        "12;Tres Repetido;Producción\n"   # repetido en el archivo
        "9999;Visita;X\n"                 # número de visitante
        "abc;Sin número;X\n"
        ";;\n"                            # fila vacía: se ignora
        "13;;Calidad\n"                   # falta nombre
    )
    body = await _preview(client, "empleados.csv", csv_text.encode("utf-8-sig"))
    assert body["summary"] == {"new": 1, "update": 1, "unchanged": 1, "error": 4}
    actions = [(r["row"], r["action"]) for r in body["rows"]]
    assert actions == [(2, "UNCHANGED"), (3, "UPDATE"), (4, "NEW"), (5, "ERROR"), (6, "ERROR"), (7, "ERROR"), (9, "ERROR")]
    assert body["rows"][1]["employee_number"] == "11"
    assert "fila 4" in body["rows"][3]["errors"][0]
    assert body["rows"][6]["errors"] == ["Falta el nombre."]

    # La vista previa no guarda nada.
    assert (await client.get("/api/employees", params={"q": "12"})).json()["total"] == 0


async def test_csv_ansi_con_comas_y_sin_encabezado(client: AsyncClient) -> None:
    await _admin(client)
    data = "20,José Núñez,Mantenimiento\n21,Peña,Almacén\n".encode("cp1252")
    body = await _preview(client, "lista.CSV", data)
    assert body["summary"]["new"] == 2
    assert body["rows"][0]["full_name"] == "José Núñez"
    assert body["rows"][0]["row"] == 1


async def test_excel_con_numeros_y_columnas_en_otro_orden(client: AsyncClient) -> None:
    await _admin(client)
    data = _xlsx([["Departamento", "Nombre completo", "No. Empleado"],
                  ["Calidad", "Ana", 3001], ["Calidad", "Beto", 3002.0], [None, None, None]])
    body = await _preview(client, "plantilla.xlsx", data)
    assert [(r["employee_number"], r["full_name"], r["action"]) for r in body["rows"]] == [
        ("3001", "Ana", "NEW"), ("3002", "Beto", "NEW")]


async def test_archivos_invalidos(client: AsyncClient) -> None:
    await _admin(client)
    for name, data, msg in [
        ("a.pdf", b"x", "Use un archivo"),
        ("a.xls", b"x", ".xls antiguo"),
        ("a.xlsx", b"no es excel", "No se pudo leer"),
        ("a.csv", b"", "vac"),
        ("a.csv", "Número,Nombre\n1,Ana\n".encode(), "Falta la columna: departamento"),
    ]:
        r = await client.post("/api/employees/import/preview", files={"file": (name, data)})
        assert r.status_code == 422, name
        assert msg in r.json()["detail"], (name, r.json())


async def test_aplicar_importacion_revalida(client: AsyncClient, app: FastAPI) -> None:
    await add_employee(app, "11", "Dos Viejo", "Calidad", status="INACTIVE")
    await _admin(client)
    rows = [
        {"row": 2, "employee_number": "11", "full_name": "Dos Nuevo", "department": "Almacén"},
        {"row": 3, "employee_number": "12", "full_name": "Tres", "department": "Producción"},
        {"row": 4, "employee_number": "x", "full_name": "Malo", "department": "X"},
    ]
    # Entre la vista previa y la confirmación alguien dio de alta el 12 a mano.
    await add_employee(app, "12", "Tres", "Producción")
    r = await client.post("/api/employees/import/apply", json={"rows": rows})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["summary"] == {"new": 0, "update": 1, "unchanged": 1, "error": 1}
    assert [e["row"] for e in body["errors"]] == [4]

    emp = (await client.get("/api/employees", params={"q": "11"})).json()["items"][0]
    # La importación actualiza datos pero no reactiva.
    assert (emp["full_name"], emp["department"], emp["status"]) == ("Dos Nuevo", "Almacén", "INACTIVE")


# --- dashboard / registros ---------------------------------------------------------


async def test_dashboard_incluye_tablets(client: AsyncClient, kiosk: Kiosk, clock: FixedClock) -> None:
    await client.post("/api/kiosk/heartbeat", json={"printer_status": "READY"}, headers=kiosk.headers)
    await _admin(client)
    dev = (await client.get("/api/dashboard/summary")).json()["devices"][0]
    assert (dev["name"], dev["online"], dev["printer_status"]) == ("Tablet 1", True, "READY")

    clock.set(datetime(2026, 9, 15, 8, 16))  # 60 s sin heartbeat
    dev = (await client.get("/api/dashboard/summary")).json()["devices"][0]
    assert dev["online"] is False


async def test_registros_mas_recientes_primero(client: AsyncClient, app: FastAPI, kiosk: Kiosk, clock: FixedClock) -> None:
    await add_employee(app, "1")
    await add_employee(app, "2")
    await kiosk.register("1")
    clock.set(datetime(2026, 9, 15, 8, 20))
    await kiosk.register("2")
    await _admin(client)
    params = {"date_from": "2026-09-15", "date_to": "2026-09-15"}
    asc = (await client.get("/api/reports/by-employee", params=params)).json()["items"]
    desc = (await client.get("/api/reports/by-employee", params={**params, "newest_first": True})).json()["items"]
    assert [r["employee_number"] for r in asc] == ["1", "2"]
    assert [r["employee_number"] for r in desc] == ["2", "1"]
