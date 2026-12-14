import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";

import { CustomSelect } from "../../ui/CustomSelect";
import { Modal } from "../Modal";
import { ToggleSwitch } from "../ToggleSwitch";
import { AdminLoader } from "../AdminLoader";
import { ResumenGestionRecepcion } from "./ResumenGestionRecepcion";
import { salaKeyFor } from "./salaListaColapsable";
import { ApiHttpError } from "../../../lib/api";
import { api } from "../../../lib/api";
import type { DigiturnoRecepcionPuesto, Sala, Sede } from "../../../types";

const inputClass =
  "mt-1 w-full rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm text-slate-800 shadow-sm focus:border-rose-300 focus:outline-none focus:ring-2 focus:ring-rose-100";

export function RecepcionGestionPanel({
  token,
  sedes,
  salas,
}: {
  token: string;
  sedes: Sede[];
  salas: Sala[];
}) {
  const navigate = useNavigate();
  const [sedeId, setSedeId] = useState<number | "">("");
  const [salaId, setSalaId] = useState<number | "">("");
  const [items, setItems] = useState<DigiturnoRecepcionPuesto[]>([]);
  const [listLoading, setListLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState<DigiturnoRecepcionPuesto | null>(null);
  const [modalSedeId, setModalSedeId] = useState<number | "">("");
  const [modalSalaId, setModalSalaId] = useState<number | "">("");
  const [nombre, setNombre] = useState("");
  const [activo, setActivo] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<DigiturnoRecepcionPuesto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [expandSalaPulse, setExpandSalaPulse] = useState<{ key: string } | null>(null);

  const salasFiltradas = useMemo(
    () => (sedeId === "" ? salas : salas.filter((s) => s.sede_id === sedeId)),
    [salas, sedeId],
  );

  const modalSalas = useMemo(
    () => (modalSedeId === "" ? [] : salas.filter((s) => s.sede_id === modalSedeId)),
    [salas, modalSedeId],
  );

  const salaSedeId = (sala_id: number) => salas.find((s) => s.id === sala_id)?.sede_id;

  const reload = useCallback(async () => {
    setListLoading(true);
    try {
      const rows = await api.digiturno.listRecepciones(token, {
        sedeId: sedeId === "" ? undefined : sedeId,
        salaId: salaId === "" ? undefined : salaId,
      });
      setItems(rows);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cargar la recepción");
    } finally {
      setListLoading(false);
    }
  }, [token, sedeId, salaId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const onGestionarPisoAsignacion = (nextSedeId: number, nextSalaId: number) => {
    navigate("/admin/digiturno/recepcion/asignacion", {
      state: { sedeId: nextSedeId, salaId: nextSalaId },
    });
  };

  const openNueva = () => {
    setEdit(null);
    setNombre("");
    setActivo(true);
    const preSede: number | "" = sedeId !== "" ? sedeId : (sedes[0]?.id ?? "");
    setModalSedeId(preSede);
    const salasDeSede =
      typeof preSede === "number" ? salas.filter((s) => s.sede_id === preSede) : [];
    setModalSalaId(salaId !== "" ? salaId : (salasDeSede[0]?.id ?? ""));
    setOpen(true);
  };

  const openEditar = (row: DigiturnoRecepcionPuesto) => {
    setEdit(row);
    setNombre(row.nombre);
    setActivo(row.activo);
    const sid = salaSedeId(row.sala_id) ?? "";
    setModalSedeId(sid);
    setModalSalaId(row.sala_id);
    setOpen(true);
  };

  const onModalSedeChange = (next: number | "") => {
    setModalSedeId(next);
    const first = next === "" ? "" : salas.find((s) => s.sede_id === next)?.id ?? "";
    setModalSalaId(first);
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (modalSalaId === "") {
      toast.error("Selecciona piso o sala");
      return;
    }
    try {
      if (edit) {
        await api.digiturno.updateRecepcion(token, edit.id, {
          sala_id: Number(modalSalaId),
          nombre: nombre.trim(),
          activo,
        });
      } else {
        await api.digiturno.createRecepcion(token, {
          sala_id: Number(modalSalaId),
          nombre: nombre.trim(),
          activo,
        });
        if (modalSedeId !== "") {
          setExpandSalaPulse({
            key: salaKeyFor(Number(modalSedeId), Number(modalSalaId)),
          });
        }
      }
      setOpen(false);
      toast.success("Guardado");
      await reload();
    } catch (err) {
      const msg =
        err instanceof ApiHttpError ? err.message : err instanceof Error ? err.message : "Error";
      toast.error(msg);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.digiturno.deleteRecepcion(token, deleteTarget.id);
      toast.success(`Puesto «${deleteTarget.nombre}» eliminado`);
      setDeleteTarget(null);
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo eliminar");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold text-slate-800">Recepciones</h2>
          <p className="mt-1 text-sm text-slate-500">
            Administra los puestos de recepción activos por sede y piso.
          </p>
        </div>
        <button
          type="button"
          onClick={openNueva}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-rose-700"
        >
          <Plus className="h-4 w-4" aria-hidden />
          Nueva recepción
        </button>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <label className="text-sm text-slate-600">
          Sede
          <CustomSelect
            className="mt-1"
            value={sedeId}
            placeholder="Todas las sedes"
            options={[
              { value: "", label: "Todas las sedes" },
              ...sedes.map((s) => ({ value: s.id, label: s.nombre })),
            ]}
            onChange={(v) => {
              setSedeId(v === "" ? "" : Number(v));
              setSalaId("");
            }}
          />
        </label>
        <label className="text-sm text-slate-600">
          Sala
          <CustomSelect
            className="mt-1"
            value={salaId}
            placeholder="Todas"
            options={[
              { value: "", label: "Todas" },
              ...salasFiltradas.map((s) => ({ value: s.id, label: s.nombre })),
            ]}
            onChange={(v) => setSalaId(v === "" ? "" : Number(v))}
          />
        </label>
      </div>

      {listLoading && items.length === 0 ? (
        <AdminLoader mensaje="Cargando configuración de recepción..." />
      ) : (
        <ResumenGestionRecepcion
          sedes={sedes}
          salas={salas}
          recepciones={items}
          sedeId={sedeId}
          salaId={salaId}
          onGestionarPisoAsignacion={onGestionarPisoAsignacion}
          onEditRecepcion={openEditar}
          onDeleteRecepcion={setDeleteTarget}
          onVerTodosLosPisos={() => setSalaId("")}
          expandSalaPulse={expandSalaPulse}
        />
      )}

      <Modal
        open={open}
        title={edit ? "Editar puesto de recepción" : "Nueva recepción"}
        onClose={() => setOpen(false)}
        onSubmit={onSubmit}
      >
        <label className="text-sm text-slate-600">
          Sede
          <CustomSelect
            className="mt-1"
            value={modalSedeId}
            placeholder="Sede…"
            options={sedes.map((s) => ({ value: s.id, label: s.nombre }))}
            onChange={(v) => onModalSedeChange(v === "" ? "" : Number(v))}
          />
        </label>
        <label className="text-sm text-slate-600">
          Piso / Sala
          <CustomSelect
            className="mt-1"
            value={modalSalaId}
            placeholder="Piso / Sala…"
            options={modalSalas.map((s) => ({ value: s.id, label: s.nombre }))}
            onChange={(v) => setModalSalaId(v === "" ? "" : Number(v))}
          />
        </label>
        <label className="text-sm text-slate-600">
          Nombre del puesto
          <input
            className={inputClass}
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            placeholder="Ej. Recepción 1, Módulo 1"
            required
            maxLength={50}
          />
        </label>
        <ToggleSwitch checked={activo} onChange={setActivo} label="Activo" />
      </Modal>

      <Modal
        open={deleteTarget !== null}
        title="Eliminar puesto de recepción"
        onClose={() => !deleting && setDeleteTarget(null)}
        onSubmit={(e) => {
          e.preventDefault();
          void confirmDelete();
        }}
        submitLabel="Eliminar"
        saving={deleting}
        savingLabel="Eliminando…"
      >
        <p className="text-sm text-slate-600">
          ¿Eliminar el puesto{" "}
          <span className="font-semibold text-slate-800">{deleteTarget?.nombre}</span>? Se quitarán
          también las letras asignadas a este puesto.
        </p>
      </Modal>
    </div>
  );
}