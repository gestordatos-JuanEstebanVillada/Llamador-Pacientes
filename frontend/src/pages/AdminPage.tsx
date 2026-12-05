import { FormEvent, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Building, Building2, Layers, Pencil, Plus, Search, Trash, X } from "lucide-react";
import toast from "react-hot-toast";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";

import { AdminAuditoria } from "../components/admin/AdminAuditoria";
import { ConsultoriosEnVivoPanel } from "../components/admin/ConsultoriosEnVivoPanel";
import { AdminDashboard } from "../components/admin/AdminDashboard";
import { AdminSidebar } from "../components/admin/AdminSidebar";
import { DigiturnoAdminRoutes } from "../components/admin/digiturno/DigiturnoAdminRoutes";
import {
  loadAdminPanelModule,
  saveAdminPanelModule,
  type AdminPanelModule,
} from "../constants/storage";
import { Modal } from "../components/admin/Modal";
import { SectionVisibilitySwitch } from "../components/admin/SectionVisibilitySwitch";
import { ToggleSwitch } from "../components/admin/ToggleSwitch";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/api";
import type {
  Consultorio,
  Medico,
  Pantalla,
  Sala,
  Sede,
  Usuario,
} from "../types";

export default function AdminPage() {
  const { token, rol, logout, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [adminModule, setAdminModule] = useState<AdminPanelModule>(() => loadAdminPanelModule());
  const [sedes, setSedes] = useState<Sede[]>([]);
  const [salas, setSalas] = useState<Sala[]>([]);
  const [consultorios, setConsultorios] = useState<Consultorio[]>([]);
  const [pantallas, setPantallas] = useState<Pantalla[]>([]);
  const [medicos, setMedicos] = useState<Medico[]>([]);
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [medicosEnVivo, setMedicosEnVivo] = useState(0);

  const reload = useCallback(async () => {
    if (!token) return;
    setError(null);
    try {
      const [se, sa, co, pa, me, us] = await Promise.all([
        api.admin.listSedes(token),
        api.admin.listSalas(token),
        api.admin.listConsultorios(token),
        api.admin.listPantallas(token),
        api.admin.listMedicos(token),
        api.admin.listUsuarios(token),
      ]);
      setSedes(se as Sede[]);
      setSalas(sa as Sala[]);
      setConsultorios(co as Consultorio[]);
      setPantallas(pa as Pantalla[]);
      setMedicos(me as Medico[]);
      setUsuarios(us as Usuario[]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error cargando datos");
    }
  }, [token]);

  useEffect(() => {
    if (!token) return;
    reload();
  }, [reload, token]);

  useEffect(() => {
<<<<<<< HEAD
    if (location.pathname.startsWith("/admin/digiturno")) {
      if (adminModule !== "digiturno") {
        setAdminModule("digiturno");
        saveAdminPanelModule("digiturno");
      }
      return;
    }
    if (adminModule === "digiturno" && location.pathname === "/admin") {
      navigate("/admin/digiturno/estadisticas", { replace: true });
    }
  }, [adminModule, location.pathname, navigate]);
=======
    if (!token) return;
    const tick = () => {
      void api.admin
        .getConsultoriosEnVivo(token)
        .then((r) => setMedicosEnVivo(r.totales.medicos_conectados))
        .catch(() => {});
    };
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, [token]);
>>>>>>> master

  if (!isAuthenticated || !token) {
    return <Navigate to="/login" replace />;
  }
  if (rol !== "ADMIN" && rol !== "GESTOR") {
    return <Navigate to="/medico/setup" replace />;
  }

  const isAdmin = rol === "ADMIN";

  const handleModuleChange = (module: AdminPanelModule) => {
    saveAdminPanelModule(module);
    setAdminModule(module);
    navigate(module === "digiturno" ? "/admin/digiturno/estadisticas" : "/admin/dashboard");
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-slate-50 text-slate-800">
<<<<<<< HEAD
      <AdminSidebar adminModule={adminModule} onModuleChange={handleModuleChange} onLogout={logout} />
=======
      <AdminSidebar
        activeTab={tab}
        onTabChange={setTab}
        onLogout={logout}
        medicosEnVivo={medicosEnVivo}
      />
>>>>>>> master

      <main className="flex-1 h-full min-w-0 overflow-y-auto p-6 bg-slate-50">
        {error && <p className="mb-4 text-red-600 text-sm">{error}</p>}

        <Routes>
          <Route path="/" element={<Navigate to="dashboard" replace />} />
          <Route
            path="dashboard"
            element={
              token ? <AdminDashboard token={token} medicos={medicos} sedes={sedes} salas={salas} /> : null
            }
          />
<<<<<<< HEAD
          <Route
            path="sedes"
            element={<CrudSedes token={token!} sedes={sedes} onSaved={reload} canEditDelete={isAdmin} />}
          />
          <Route
            path="salas"
            element={<CrudSalas token={token!} sedes={sedes} salas={salas} onSaved={reload} canEditDelete={isAdmin} />}
          />
          <Route
            path="consultorios"
            element={
              <CrudConsultorios
                token={token!}
                sedes={sedes}
                salas={salas}
                consultorios={consultorios}
                onSaved={reload}
                canEditDelete={isAdmin}
              />
            }
          />
          <Route
            path="pantallas"
            element={<CrudPantallas token={token!} pantallas={pantallas} onSaved={reload} canEditDelete={isAdmin} />}
          />
          <Route
            path="medicos"
            element={<CrudMedicos token={token!} medicos={medicos} onSaved={reload} canEditDelete={isAdmin} />}
          />
          <Route
            path="usuarios"
            element={
              <CrudUsuarios
                variant="llamador"
                token={token!}
                medicos={medicos}
                usuarios={usuarios}
                onSaved={reload}
                canEditDelete={isAdmin}
                canCreateUser={isAdmin}
              />
            }
          />
          <Route
            path="digiturno/usuarios"
            element={
              <CrudUsuarios
                variant="digiturno"
                token={token!}
                medicos={medicos}
                usuarios={usuarios}
                onSaved={reload}
                canEditDelete={isAdmin}
                canCreateUser={isAdmin}
              />
            }
          />
          <Route path="auditoria" element={token ? <AdminAuditoria token={token} /> : null} />
          <Route
            path="digiturno/*"
            element={
              token ? <DigiturnoAdminRoutes token={token} sedes={sedes} salas={salas} /> : <Navigate to="/login" replace />
            }
          />
        </Routes>
=======
        )}
        {tab === "pantallas" && (
          <CrudPantallas token={token} pantallas={pantallas} onSaved={reload} canEditDelete={isAdmin} />
        )}
        {tab === "usuarios" && (
          <CrudUsuarios
            token={token}
            usuarios={usuarios}
            onSaved={reload}
            canEditDelete={isAdmin}
            canCreateUser={isAdmin}
          />
        )}
        {tab === "auditoria" && token && <AdminAuditoria token={token} />}
        {tab === "ocupacion_vivo" && token && (
          <ConsultoriosEnVivoPanel token={token} onTotalesChange={setMedicosEnVivo} />
        )}
>>>>>>> master
      </main>
    </div>
  );
}

function CrudSection({
  title,
  description,
  onNew,
  newLabel,
  showNew = true,
  children,
}: {
  title: string;
  description?: string;
  onNew: () => void;
  newLabel: string;
  showNew?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold text-slate-800">{title}</h2>
          {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
        </div>
        {showNew && (
          <button
            type="button"
            onClick={onNew}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-rose-700 transition-colors shadow-sm"
          >
            <Plus className="h-4 w-4" aria-hidden />
            {newLabel}
          </button>
        )}
      </div>
      {children}
    </div>
  );
}

const DELETE_CONFIRM = "¿Estás seguro de que deseas eliminar este registro?";

const PAGE_SIZE = 25;

const LLAMADOR_USER_ROLES = ["ADMIN", "GESTOR", "MEDICO", "PANTALLA"] as const;
const DIGITURNO_USER_ROLES = ["ADMIN", "RECEPCION", "FACTURACION", "PANTALLA"] as const;

const SHARED_USER_ROLES = new Set<string>(["ADMIN", "PANTALLA"]);

function usuarioRolBadge(rol: string, variant: "llamador" | "digiturno") {
  if (SHARED_USER_ROLES.has(rol)) {
    return (
      <span className="inline-flex rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-semibold text-violet-800 ring-1 ring-violet-100">
        {rol} · Compartido
      </span>
    );
  }
  if (variant === "digiturno" && (rol === "RECEPCION" || rol === "FACTURACION")) {
    return (
      <span className="inline-flex rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-semibold text-rose-700 ring-1 ring-rose-100">
        {rol}
      </span>
    );
  }
  return <span className="text-slate-800">{rol}</span>;
}

function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function filterInputClass() {
  return "w-full rounded-lg border border-gray-200 bg-white py-2 pl-9 pr-9 text-sm text-slate-800 outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20";
}

function AdminSearchInput({
  value,
  onChange,
  placeholder,
  id,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  id: string;
}) {
  return (
    <div className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
      <input
        id={id}
        type="search"
        className={filterInputClass()}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value.trim() !== "" && (
        <button
          type="button"
          onClick={() => onChange("")}
          className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          aria-label="Limpiar búsqueda"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      )}
    </div>
  );
}

function TablePaginationFooter({
  currentPage,
  totalPages,
  totalFiltered,
  startItem,
  endItem,
  onPrevious,
  onNext,
}: {
  currentPage: number;
  totalPages: number;
  totalFiltered: number;
  startItem: number;
  endItem: number;
  onPrevious: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-gray-100 px-6 py-3.5 text-sm text-slate-600 sm:flex-row">
      <p>
        Mostrando {startItem}–{endItem} de {totalFiltered} registros
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={currentPage <= 1}
          onClick={onPrevious}
          className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Anterior
        </button>
        <span className="inline-flex items-center rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-medium text-white">
          Página {currentPage} de {totalPages}
        </span>
        <button
          type="button"
          disabled={currentPage >= totalPages}
          onClick={onNext}
          className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Siguiente
        </button>
      </div>
    </div>
  );
}

function usePaginatedSlice<T>(items: T[], currentPage: number) {
  const totalFiltered = items.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / PAGE_SIZE));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safePage - 1) * PAGE_SIZE;
  const pageItems = items.slice(startIndex, startIndex + PAGE_SIZE);
  const startItem = totalFiltered === 0 ? 0 : startIndex + 1;
  const endItem = totalFiltered === 0 ? 0 : Math.min(startIndex + PAGE_SIZE, totalFiltered);
  return { pageItems, totalFiltered, totalPages, safePage, startItem, endItem };
}

function toastDeleteError(err: unknown) {
  const message =
    err instanceof Error && err.message
      ? err.message
      : "Error al intentar eliminar el registro";
  toast.error(message);
}

function EditRowButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-rose-600 transition-colors"
    >
      <Pencil className="h-3.5 w-3.5" aria-hidden />
      Editar
    </button>
  );
}

function DeleteRowButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 hover:bg-rose-50 transition-colors"
      aria-label="Eliminar"
    >
      <Trash className="h-3.5 w-3.5" aria-hidden />
      Eliminar
    </button>
  );
}

function RowActions({ onEdit, onDelete }: { onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      <EditRowButton onClick={onEdit} />
      <DeleteRowButton onClick={onDelete} />
    </div>
  );
}

function actionsHeader(canEditDelete: boolean) {
  return canEditDelete ? (["Acciones"] as const) : ([] as const);
}

function actionsCell(
  canEditDelete: boolean,
  key: string,
  onEdit: () => void,
  onDelete: () => void,
): ReactNode[] {
  return canEditDelete
    ? [<RowActions key={key} onEdit={onEdit} onDelete={() => void onDelete()} />]
    : [];
}

function CollapsibleAccordionBar({
  switchId,
  icon,
  title,
  countLabel,
  open,
  onToggle,
  children,
}: {
  switchId: string;
  icon: ReactNode;
  title: string;
  countLabel: string;
  open: boolean;
  onToggle: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <motion.div layout className="overflow-hidden rounded-xl border border-slate-200/80 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/70 px-4 py-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {icon}
          <span className="truncate font-semibold text-slate-800">{title}</span>
          <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
            {countLabel}
          </span>
        </div>
        <SectionVisibilitySwitch id={switchId} visible={open} onChange={onToggle} />
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="body"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div className="p-3 pt-2">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}

function groupSalasBySede(salas: Sala[], sedes: Sede[]) {
  return [...sedes]
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"))
    .map((sede) => ({
      sede,
      salas: salas
        .filter((s) => s.sede_id === sede.id)
        .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
    }))
    .filter((g) => g.salas.length > 0);
}

function groupConsultoriosBySedeAndSala(consultorios: Consultorio[]) {
  const bySede = consultorios.reduce<Record<string, Consultorio[]>>((acc, c) => {
    const key = String(c.sede_id ?? c.sede_nombre ?? "sin-sede");
    (acc[key] ??= []).push(c);
    return acc;
  }, {});

  return Object.values(bySede)
    .map((items) => {
      const sedeName = items[0]?.sede_nombre ?? "Sin sede";
      const bySala = items.reduce<Record<number, Consultorio[]>>((acc, c) => {
        (acc[c.sala_id] ??= []).push(c);
        return acc;
      }, {});
      const salas = Object.entries(bySala)
        .map(([salaId, list]) => ({
          salaId: Number(salaId),
          salaName: list[0]?.sala_nombre ?? `Sala ${salaId}`,
          consultorios: [...list].sort((a, b) => a.numero.localeCompare(b.numero, "es")),
        }))
        .sort((a, b) => a.salaName.localeCompare(b.salaName, "es"));
      return { sedeName, salas };
    })
    .sort((a, b) => a.sedeName.localeCompare(b.sedeName, "es"));
}

function FieldLabel({ children }: { children: ReactNode }) {
  return <label className="block text-sm text-slate-700 space-y-1">{children}</label>;
}

function inputClass() {
  return "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-slate-800 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/30 outline-none";
}

function CrudSedes({
  token,
  sedes,
  onSaved,
  canEditDelete,
}: {
  token: string;
  sedes: Sede[];
  onSaved: () => void | Promise<void>;
  canEditDelete: boolean;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [nombre, setNombre] = useState("");
  const [edit, setEdit] = useState<Sede | null>(null);
  const [editNombre, setEditNombre] = useState("");
  const [editActivo, setEditActivo] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const openCreate = () => {
    setNombre("");
    setCreateOpen(true);
  };

  const onCreate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.admin.createSede(token, { nombre, activo: true });
      setNombre("");
      setCreateOpen(false);
      toast.success("Sede creada correctamente");
      onSaved();
    } catch {
      toast.error("Ocurrió un error al procesar la solicitud");
    }
  };

  const openEdit = (s: Sede) => {
    setEdit(s);
    setEditNombre(s.nombre);
    setEditActivo(s.activo);
    setFormError(null);
  };

  const onUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    setSaving(true);
    setFormError(null);
    try {
      await api.admin.updateSede(token, edit.id, { nombre: editNombre, activo: editActivo });
      setEdit(null);
      toast.success("Sede actualizada correctamente");
      onSaved();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Error al guardar");
      toast.error("Ocurrió un error al procesar la solicitud");
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async (id: number) => {
    if (!window.confirm(DELETE_CONFIRM)) return;
    try {
      await api.admin.deleteSede(token, id);
      toast.success("Sede eliminada");
      await onSaved();
    } catch (err) {
      toastDeleteError(err);
    }
  };

  return (
    <CrudSection title="Sedes" description="Administre las sedes de la institución." onNew={openCreate} newLabel="Nueva sede">
      <EntityTable
        headers={["Nombre", "Activo", ...actionsHeader(canEditDelete)]}
        rows={sedes.map((s) => [
          s.nombre,
          s.activo ? "Sí" : "No",
          ...actionsCell(canEditDelete, `actions-${s.id}`, () => openEdit(s), () => onDelete(s.id)),
        ])}
      />
      <Modal
        open={createOpen}
        title="Nueva sede"
        onClose={() => setCreateOpen(false)}
        onSubmit={onCreate}
        submitLabel="Crear"
      >
        <FieldLabel>
          Nombre
          <input
            className={inputClass()}
            placeholder="Nombre de la sede"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            required
          />
        </FieldLabel>
      </Modal>
      <Modal
        open={!!edit}
        title="Editar sede"
        onClose={() => setEdit(null)}
        onSubmit={onUpdate}
        saving={saving}
      >
        <FieldLabel>
          Nombre
          <input
            className={inputClass()}
            value={editNombre}
            onChange={(e) => setEditNombre(e.target.value)}
            required
          />
        </FieldLabel>
        <ToggleSwitch checked={editActivo} onChange={setEditActivo} label="Estado" />
        {formError && <p className="text-sm text-red-600">{formError}</p>}
      </Modal>
    </CrudSection>
  );
}

function CrudSalas({
  token,
  sedes,
  salas,
  onSaved,
  canEditDelete,
}: {
  token: string;
  sedes: Sede[];
  salas: Sala[];
  onSaved: () => void;
  canEditDelete: boolean;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [sedeId, setSedeId] = useState<number | "">("");
  const [nombre, setNombre] = useState("");
  const [edit, setEdit] = useState<Sala | null>(null);
  const [editSedeId, setEditSedeId] = useState<number | "">("");
  const [editNombre, setEditNombre] = useState("");
  const [editActivo, setEditActivo] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [openSedesSalas, setOpenSedesSalas] = useState<Record<number, boolean>>({});

  const openCreate = () => {
    setSedeId("");
    setNombre("");
    setCreateOpen(true);
  };

  const onCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (sedeId === "") return;
    try {
      await api.admin.createSala(token, { sede_id: sedeId, nombre, activo: true });
      setNombre("");
      setCreateOpen(false);
      toast.success("Sala creada correctamente");
      onSaved();
    } catch {
      toast.error("Ocurrió un error al procesar la solicitud");
    }
  };

  const openEdit = (s: Sala) => {
    setEdit(s);
    setEditSedeId(s.sede_id);
    setEditNombre(s.nombre);
    setEditActivo(s.activo);
    setFormError(null);
  };

  const onUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!edit || editSedeId === "") return;
    setSaving(true);
    try {
      await api.admin.updateSala(token, edit.id, {
        sede_id: Number(editSedeId),
        nombre: editNombre,
        activo: editActivo,
      });
      setEdit(null);
      toast.success("Sala actualizada correctamente");
      onSaved();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Error al guardar");
      toast.error("Ocurrió un error al procesar la solicitud");
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async (id: number) => {
    if (!window.confirm(DELETE_CONFIRM)) return;
    try {
      await api.admin.deleteSala(token, id);
      toast.success("Sala eliminada");
      await onSaved();
    } catch (err) {
      toastDeleteError(err);
    }
  };

  const salasGrouped = groupSalasBySede(salas, sedes);

  return (
    <CrudSection title="Salas" description="Salas de atención asociadas a cada sede." onNew={openCreate} newLabel="Nueva sala">
      {salasGrouped.length === 0 ? (
        <p className="text-sm text-slate-500">No hay salas registradas.</p>
      ) : (
        <div className="space-y-4">
          {salasGrouped.map(({ sede, salas: groupSalas }) => {
            const open = Boolean(openSedesSalas[sede.id]);
            const count = groupSalas.length;
            return (
              <CollapsibleAccordionBar
                key={sede.id}
                switchId={`salas-sede-${sede.id}`}
                icon={<Building2 className="h-5 w-5 shrink-0 text-[#E11D48]" aria-hidden />}
                title={sede.nombre}
                countLabel={`${count} ${count === 1 ? "sala" : "salas"}`}
                open={open}
                onToggle={(v) => setOpenSedesSalas((prev) => ({ ...prev, [sede.id]: v }))}
              >
                <EntityTable
                  headers={["Nombre", "Activo", ...actionsHeader(canEditDelete)]}
                  rows={groupSalas.map((s) => [
                    s.nombre,
                    s.activo ? "Sí" : "No",
                    ...actionsCell(canEditDelete, `actions-${s.id}`, () => openEdit(s), () => onDelete(s.id)),
                  ])}
                />
              </CollapsibleAccordionBar>
            );
          })}
        </div>
      )}
      <Modal
        open={createOpen}
        title="Nueva sala"
        onClose={() => setCreateOpen(false)}
        onSubmit={onCreate}
        submitLabel="Crear"
      >
        <FieldLabel>
          Sede
          <select
            className={inputClass()}
            value={sedeId}
            onChange={(e) => setSedeId(Number(e.target.value))}
            required
          >
            <option value="">Sede...</option>
            {sedes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </FieldLabel>
        <FieldLabel>
          Nombre
          <input
            className={inputClass()}
            placeholder="Nombre de la sala"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            required
          />
        </FieldLabel>
      </Modal>
      <Modal open={!!edit} title="Editar sala" onClose={() => setEdit(null)} onSubmit={onUpdate} saving={saving}>
        <FieldLabel>
          Sede
          <select
            className={inputClass()}
            value={editSedeId}
            onChange={(e) => setEditSedeId(Number(e.target.value))}
            required
          >
            {sedes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </FieldLabel>
        <FieldLabel>
          Nombre
          <input className={inputClass()} value={editNombre} onChange={(e) => setEditNombre(e.target.value)} required />
        </FieldLabel>
        <ToggleSwitch checked={editActivo} onChange={setEditActivo} label="Estado" />
        {formError && <p className="text-sm text-red-600">{formError}</p>}
      </Modal>
    </CrudSection>
  );
}

function CrudConsultorios({
  token,
  sedes,
  salas,
  consultorios,
  onSaved,
  canEditDelete,
}: {
  token: string;
  sedes: Sede[];
  salas: Sala[];
  consultorios: Consultorio[];
  onSaved: () => void;
  canEditDelete: boolean;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [sedeId, setSedeId] = useState<number | "">("");
  const [salaId, setSalaId] = useState<number | "">("");
  const [numero, setNumero] = useState("");
  const [descripcion, setDescripcion] = useState("");
  const [edit, setEdit] = useState<Consultorio | null>(null);
  const [editSedeId, setEditSedeId] = useState<number | "">("");
  const [editSalaId, setEditSalaId] = useState<number | "">("");
  const [editNumero, setEditNumero] = useState("");
  const [editDescripcion, setEditDescripcion] = useState("");
  const [editActivo, setEditActivo] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [openPisosConsultorios, setOpenPisosConsultorios] = useState<Record<number, boolean>>({});

  const salasForSede = (id: number | "") =>
    id === "" ? [] : salas.filter((s) => s.sede_id === id);

  const openCreate = () => {
    setSedeId("");
    setSalaId("");
    setNumero("");
    setDescripcion("");
    setCreateOpen(true);
  };

  const onCreateSedeChange = (next: number | "") => {
    setSedeId(next);
    setSalaId("");
  };

  const onEditSedeChange = (next: number | "") => {
    setEditSedeId(next);
    const allowed = salasForSede(next);
    if (editSalaId !== "" && !allowed.some((s) => s.id === editSalaId)) {
      setEditSalaId("");
    }
  };

  const onCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (salaId === "") return;
    try {
      await api.admin.createConsultorio(token, {
        sala_id: salaId,
        numero,
        descripcion: descripcion || null,
        activo: true,
      });
      setNumero("");
      setDescripcion("");
      setCreateOpen(false);
      toast.success("Consultorio creado correctamente");
      onSaved();
    } catch {
      toast.error("Ocurrió un error al procesar la solicitud");
    }
  };

  const openEdit = (c: Consultorio) => {
    setEdit(c);
    const sala = salas.find((s) => s.id === c.sala_id);
    setEditSedeId(c.sede_id ?? sala?.sede_id ?? "");
    setEditSalaId(c.sala_id);
    setEditNumero(c.numero);
    setEditDescripcion(c.descripcion ?? "");
    setEditActivo(c.activo);
    setFormError(null);
  };

  const onUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!edit || editSalaId === "") return;
    setSaving(true);
    try {
      await api.admin.updateConsultorio(token, edit.id, {
        sala_id: Number(editSalaId),
        numero: editNumero,
        descripcion: editDescripcion || null,
        activo: editActivo,
      });
      setEdit(null);
      toast.success("Consultorio actualizado correctamente");
      onSaved();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Error al guardar");
      toast.error("Ocurrió un error al procesar la solicitud");
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async (id: number) => {
    if (!window.confirm(DELETE_CONFIRM)) return;
    try {
      await api.admin.deleteConsultorio(token, id);
      toast.success("Consultorio eliminado");
      await onSaved();
    } catch {
      toast.error("Ocurrió un error al procesar la solicitud");
    }
  };

  const consultoriosGrouped = groupConsultoriosBySedeAndSala(consultorios);

  return (
    <CrudSection
      title="Consultorios"
      description="Consultorios visibles en pantalla por sala."
      onNew={openCreate}
      newLabel="Nuevo consultorio"
    >
      {consultoriosGrouped.length === 0 ? (
        <p className="text-sm text-slate-500">No hay consultorios registrados.</p>
      ) : (
        <div className="space-y-10">
          {consultoriosGrouped.map((sedeGroup) => (
            <section key={sedeGroup.sedeName}>
              <h3 className="mb-4 flex items-center border-b border-gray-200 pb-2 text-lg font-bold text-slate-700">
                <Building className="mr-2 h-5 w-5 shrink-0 text-slate-500" aria-hidden />
                {sedeGroup.sedeName}
              </h3>
              <div className="mt-4 space-y-3 pl-0 md:pl-2">
                {sedeGroup.salas.map((salaGroup) => {
                  const open = Boolean(openPisosConsultorios[salaGroup.salaId]);
                  const count = salaGroup.consultorios.length;
                  return (
                    <CollapsibleAccordionBar
                      key={salaGroup.salaId}
                      switchId={`consultorios-sala-${salaGroup.salaId}`}
                      icon={<Layers className="h-4 w-4 shrink-0 text-[#E11D48]" aria-hidden />}
                      title={salaGroup.salaName}
                      countLabel={`${count} ${count === 1 ? "consultorio" : "consultorios"}`}
                      open={open}
                      onToggle={(v) =>
                        setOpenPisosConsultorios((prev) => ({ ...prev, [salaGroup.salaId]: v }))
                      }
                    >
                      <EntityTable
                        headers={["Número", "Descripción", "Activo", ...actionsHeader(canEditDelete)]}
                        rows={salaGroup.consultorios.map((c) => [
                          c.numero,
                          c.descripcion ?? "-",
                          c.activo ? "Sí" : "No",
                          ...actionsCell(
                            canEditDelete,
                            `actions-${c.id}`,
                            () => openEdit(c),
                            () => onDelete(c.id),
                          ),
                        ])}
                      />
                    </CollapsibleAccordionBar>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
      <Modal
        open={createOpen}
        title="Nuevo consultorio"
        onClose={() => setCreateOpen(false)}
        onSubmit={onCreate}
        submitLabel="Crear"
      >
        <FieldLabel>
          Sede
          <select
            className={inputClass()}
            value={sedeId}
            onChange={(e) => onCreateSedeChange(e.target.value ? Number(e.target.value) : "")}
            required
          >
            <option value="">Sede...</option>
            {sedes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </FieldLabel>
        <FieldLabel>
          Sala / Piso
          <select
            className={inputClass()}
            value={salaId}
            onChange={(e) => setSalaId(e.target.value ? Number(e.target.value) : "")}
            required
            disabled={sedeId === ""}
          >
            <option value="">Sala...</option>
            {salasForSede(sedeId).map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </FieldLabel>
        <FieldLabel>
          Número visible
          <input className={inputClass()} value={numero} onChange={(e) => setNumero(e.target.value)} required />
        </FieldLabel>
        <FieldLabel>
          Descripción
          <input
            className={inputClass()}
            placeholder="Opcional"
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
          />
        </FieldLabel>
      </Modal>
      <Modal open={!!edit} title="Editar consultorio" onClose={() => setEdit(null)} onSubmit={onUpdate} saving={saving}>
        <FieldLabel>
          Sede
          <select
            className={inputClass()}
            value={editSedeId}
            onChange={(e) => onEditSedeChange(e.target.value ? Number(e.target.value) : "")}
            required
          >
            <option value="">Sede...</option>
            {sedes.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </FieldLabel>
        <FieldLabel>
          Sala / Piso
          <select
            className={inputClass()}
            value={editSalaId}
            onChange={(e) => setEditSalaId(e.target.value ? Number(e.target.value) : "")}
            required
            disabled={editSedeId === ""}
          >
            <option value="">Sala...</option>
            {salasForSede(editSedeId).map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </FieldLabel>
        <FieldLabel>
          Número visible
          <input className={inputClass()} value={editNumero} onChange={(e) => setEditNumero(e.target.value)} required />
        </FieldLabel>
        <FieldLabel>
          Descripción
          <input className={inputClass()} value={editDescripcion} onChange={(e) => setEditDescripcion(e.target.value)} />
        </FieldLabel>
        <ToggleSwitch checked={editActivo} onChange={setEditActivo} label="Estado" />
        {formError && <p className="text-sm text-red-600">{formError}</p>}
      </Modal>
    </CrudSection>
  );
}

function CrudPantallas({
  token,
  pantallas,
  onSaved,
  canEditDelete,
}: {
  token: string;
  pantallas: Pantalla[];
  onSaved: () => void;
  canEditDelete: boolean;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [nombre, setNombre] = useState("");
  const [codigo, setCodigo] = useState("");
  const [edit, setEdit] = useState<Pantalla | null>(null);
  const [editNombre, setEditNombre] = useState("");
  const [editCodigo, setEditCodigo] = useState("");
  const [editActivo, setEditActivo] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const openCreate = () => {
    setNombre("");
    setCodigo("");
    setCreateOpen(true);
  };

  const onCreate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.admin.createPantalla(token, {
        nombre,
        codigo,
        activo: true,
      });
      setNombre("");
      setCodigo("");
      setCreateOpen(false);
      toast.success("Pantalla creada correctamente");
      onSaved();
    } catch {
      toast.error("Ocurrió un error al procesar la solicitud");
    }
  };

  const openEdit = (p: Pantalla) => {
    setEdit(p);
    setEditNombre(p.nombre);
    setEditCodigo(p.codigo);
    setEditActivo(p.activo);
    setFormError(null);
  };

  const onUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    setSaving(true);
    try {
      await api.admin.updatePantalla(token, edit.id, {
        nombre: editNombre,
        codigo: editCodigo,
        activo: editActivo,
      });
      setEdit(null);
      toast.success("Pantalla actualizada correctamente");
      onSaved();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Error al guardar");
      toast.error("Ocurrió un error al procesar la solicitud");
    } finally {
      setSaving(false);
    }
  };

  const onDelete = async (id: number) => {
    if (!window.confirm(DELETE_CONFIRM)) return;
    try {
      await api.admin.deletePantalla(token, id);
      toast.success("Pantalla eliminada");
      await onSaved();
    } catch {
      toast.error("Ocurrió un error al procesar la solicitud");
    }
  };

  return (
    <CrudSection
      title="Pantallas"
      description="Dispositivos independientes; sede y sala se eligen en /pantalla/setup."
      onNew={openCreate}
      newLabel="Nueva pantalla"
    >
      <EntityTable
        headers={["Nombre", "Código / URL", "Activo", ...actionsHeader(canEditDelete)]}
        rows={pantallas.map((p) => [
          p.nombre,
          p.codigo,
          p.activo ? "Sí" : "No",
          ...actionsCell(canEditDelete, `actions-${p.id}`, () => openEdit(p), () => onDelete(p.id)),
        ])}
      />
      <Modal
        open={createOpen}
        title="Nueva pantalla"
        onClose={() => setCreateOpen(false)}
        onSubmit={onCreate}
        submitLabel="Crear"
      >
        <FieldLabel>
          Nombre
          <input className={inputClass()} placeholder="Nombre pantalla" value={nombre} onChange={(e) => setNombre(e.target.value)} required />
        </FieldLabel>
        <FieldLabel>
          Identificador (URL)
          <input className={inputClass()} placeholder="Código URL" value={codigo} onChange={(e) => setCodigo(e.target.value)} required />
        </FieldLabel>
      </Modal>
      <Modal open={!!edit} title="Editar pantalla" onClose={() => setEdit(null)} onSubmit={onUpdate} saving={saving}>
        <FieldLabel>
          Nombre
          <input className={inputClass()} value={editNombre} onChange={(e) => setEditNombre(e.target.value)} required />
        </FieldLabel>
        <FieldLabel>
          Identificador (URL)
          <input className={inputClass()} value={editCodigo} onChange={(e) => setEditCodigo(e.target.value)} required />
        </FieldLabel>
        <ToggleSwitch checked={editActivo} onChange={setEditActivo} label="Estado" />
        {formError && <p className="text-sm text-red-600">{formError}</p>}
      </Modal>
    </CrudSection>
  );
}

<<<<<<< HEAD
function CrudMedicos({
  token,
  medicos,
  onSaved,
  canEditDelete,
}: {
  token: string;
  medicos: Medico[];
  onSaved: () => void;
  canEditDelete: boolean;
}) {
  const [createOpen, setCreateOpen] = useState(false);
  const [nombre, setNombre] = useState("");
  const [edit, setEdit] = useState<Medico | null>(null);
  const [editNombre, setEditNombre] = useState("");
  const [editActivo, setEditActivo] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const openCreate = () => {
    setNombre("");
    setCreateOpen(true);
  };

  const onCreate = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await api.admin.createMedico(token, { nombre, activo: true });
      setNombre("");
      setCreateOpen(false);
      toast.success("Médico creado correctamente");
      onSaved();
    } catch {
      toast.error("Ocurrió un error al procesar la solicitud");
    }
  };

  const openEdit = (m: Medico) => {
    setEdit(m);
    setEditNombre(m.nombre);
    setEditActivo(m.activo);
    setFormError(null);
  };

  const onUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    setSaving(true);
    try {
      await api.admin.updateMedico(token, edit.id, { nombre: editNombre, activo: editActivo });
      setEdit(null);
      toast.success("Médico actualizado correctamente");
      onSaved();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Error al guardar");
      toast.error("Ocurrió un error al procesar la solicitud");
    } finally {
      setSaving(false);
    }
  };

  const [searchNombre, setSearchNombre] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  const filteredMedicos = useMemo(() => {
    const q = normalizeSearchText(searchNombre);
    if (!q) return medicos;
    return medicos.filter((m) => normalizeSearchText(m.nombre).includes(q));
  }, [medicos, searchNombre]);

  const { pageItems, totalFiltered, totalPages, safePage, startItem, endItem } = usePaginatedSlice(
    filteredMedicos,
    currentPage,
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [searchNombre]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const onDelete = async (id: number) => {
    if (!window.confirm(DELETE_CONFIRM)) return;
    try {
      await api.admin.deleteMedico(token, id);
      toast.success("Médico eliminado");
      await onSaved();
    } catch {
      toast.error("Ocurrió un error al procesar la solicitud");
    }
  };

  const emptyMedicosMessage =
    filteredMedicos.length === 0
      ? searchNombre.trim()
        ? "No se encontraron médicos que coincidan con la búsqueda."
        : undefined
      : undefined;

  return (
    <CrudSection title="Médicos" description="Profesionales que pueden llamar pacientes." onNew={openCreate} newLabel="Nuevo médico">
      <AdminSearchInput
        id="medicos-search"
        value={searchNombre}
        onChange={setSearchNombre}
        placeholder="Buscar por nombre del médico..."
      />
      <EntityTable
        headers={["ID", "Nombre", "Activo", ...actionsHeader(canEditDelete)]}
        emptyMessage={emptyMedicosMessage}
        footer={
          <TablePaginationFooter
            currentPage={safePage}
            totalPages={totalPages}
            totalFiltered={totalFiltered}
            startItem={startItem}
            endItem={endItem}
            onPrevious={() => setCurrentPage((p) => Math.max(1, p - 1))}
            onNext={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
          />
        }
        rows={pageItems.map((m) => [
          m.id,
          m.nombre,
          m.activo ? "Sí" : "No",
          ...actionsCell(canEditDelete, `actions-${m.id}`, () => openEdit(m), () => onDelete(m.id)),
        ])}
      />
      <Modal
        open={createOpen}
        title="Nuevo médico"
        onClose={() => setCreateOpen(false)}
        onSubmit={onCreate}
        submitLabel="Crear"
      >
        <FieldLabel>
          Nombre
          <input
            className={inputClass()}
            placeholder="Nombre del médico"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            required
          />
        </FieldLabel>
      </Modal>
      <Modal open={!!edit} title="Editar médico" onClose={() => setEdit(null)} onSubmit={onUpdate} saving={saving}>
        <FieldLabel>
          Nombre
          <input className={inputClass()} value={editNombre} onChange={(e) => setEditNombre(e.target.value)} required />
        </FieldLabel>
        <ToggleSwitch checked={editActivo} onChange={setEditActivo} label="Estado" />
        {formError && <p className="text-sm text-red-600">{formError}</p>}
      </Modal>
    </CrudSection>
  );
}

type UsuarioRol = "ADMIN" | "GESTOR" | "MEDICO" | "PANTALLA" | "RECEPCION" | "FACTURACION";
=======
type UsuarioRol = "ADMIN" | "GESTOR" | "MEDICO" | "PANTALLA";
>>>>>>> master

function CrudUsuarios({
  variant = "llamador",
  token,
  usuarios,
  onSaved,
  canEditDelete,
  canCreateUser,
}: {
  variant?: "llamador" | "digiturno";
  token: string;
  usuarios: Usuario[];
  onSaved: () => void;
  canEditDelete: boolean;
  canCreateUser: boolean;
}) {
  const moduleRoles = variant === "digiturno" ? DIGITURNO_USER_ROLES : LLAMADOR_USER_ROLES;
  const defaultCreateRol: UsuarioRol = variant === "digiturno" ? "RECEPCION" : "MEDICO";
  const [createOpen, setCreateOpen] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [rol, setRol] = useState<UsuarioRol>("MEDICO");
  const [medicoNombre, setMedicoNombre] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);

  const [edit, setEdit] = useState<Usuario | null>(null);
  const [editUsername, setEditUsername] = useState("");
  const [editPassword, setEditPassword] = useState("");
  const [editRol, setEditRol] = useState<UsuarioRol>("MEDICO");
  const [editMedicoNombre, setEditMedicoNombre] = useState("");
  const [editActivo, setEditActivo] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const openCreate = () => {
    setUsername("");
    setPassword("");
<<<<<<< HEAD
    setRol(defaultCreateRol);
    setMedicoId("");
=======
    setRol("MEDICO");
    setMedicoNombre("");
>>>>>>> master
    setCreateError(null);
    setCreateOpen(true);
  };

  const formatRolLabel = (r: string) => {
    if (SHARED_USER_ROLES.has(r)) return `${r} (Compartido)`;
    return r;
  };

  const onCreate = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const usernameNorm = username.trim().toUpperCase();
    if (rol === "MEDICO" && !medicoNombre.trim()) {
      setCreateError("Ingresa el nombre del médico");
      return;
    }
    try {
      await api.admin.createUsuario(token, {
        username: usernameNorm,
        password,
        rol,
        medico_nombre: rol === "MEDICO" ? medicoNombre.trim().toUpperCase() : null,
        activo: true,
      });
      setUsername("");
      setPassword("");
      setMedicoNombre("");
      setCreateOpen(false);
      toast.success("Usuario creado correctamente");
      onSaved();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error al crear usuario";
      setCreateError(msg);
      toast.error(msg);
    }
  };

  const openEdit = (u: Usuario) => {
    setEdit(u);
    setEditUsername(u.username);
    setEditPassword("");
    setEditRol(u.rol);
    setEditMedicoNombre(u.medico_nombre ?? "");
    setEditActivo(u.activo);
    setFormError(null);
  };

  const onUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!edit) return;
    if (editRol === "MEDICO" && !editMedicoNombre.trim()) {
      setFormError("Ingresa el nombre del médico");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const payload: Record<string, unknown> = {
        username: editUsername.trim().toUpperCase(),
        rol: editRol,
        activo: editActivo,
        medico_nombre: editRol === "MEDICO" ? editMedicoNombre.trim().toUpperCase() : null,
      };
      if (editPassword.trim()) {
        payload.password = editPassword;
      }
      await api.admin.updateUsuario(token, edit.id, payload);
      setEdit(null);
      toast.success("Usuario actualizado correctamente");
      onSaved();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Error al guardar";
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedRole, setSelectedRole] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

<<<<<<< HEAD
  const medicoNombreById = useMemo(() => {
    const map = new Map<number, string>();
    for (const m of medicos) map.set(m.id, m.nombre);
    return map;
  }, [medicos]);

  const roleOptions = useMemo(() => [...moduleRoles].sort((a, b) => a.localeCompare(b)), [moduleRoles]);
=======
  const roleOptions = useMemo(() => {
    const fromData = usuarios.map((u) => u.rol).filter(Boolean);
    return [...new Set([...STANDARD_USER_ROLES, ...fromData])].sort((a, b) => a.localeCompare(b));
  }, [usuarios]);
>>>>>>> master

  const filtersActive = searchQuery.trim() !== "" || selectedRole !== "";

  const usuariosModulo = useMemo(
    () => usuarios.filter((u) => (moduleRoles as readonly string[]).includes(u.rol)),
    [usuarios, moduleRoles],
  );

  const filteredUsuarios = useMemo(() => {
    const q = normalizeSearchText(searchQuery);
    return usuariosModulo.filter((u) => {
      if (selectedRole && u.rol !== selectedRole) return false;
      if (!q) return true;
      const matchesUsername = normalizeSearchText(u.username).includes(q);
      const matchesMedico = normalizeSearchText(u.medico_nombre ?? "").includes(q);
      const matchesIdemed = normalizeSearchText(String(u.idemed ?? "")).includes(q);
      return matchesUsername || matchesMedico || matchesIdemed;
    });
<<<<<<< HEAD
  }, [usuariosModulo, searchQuery, selectedRole, medicoNombreById]);
=======
  }, [usuarios, searchQuery, selectedRole]);
>>>>>>> master

  const { pageItems, totalFiltered, totalPages, safePage, startItem, endItem } = usePaginatedSlice(
    filteredUsuarios,
    currentPage,
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, selectedRole]);

  useEffect(() => {
    if (currentPage > totalPages) {
      setCurrentPage(totalPages);
    }
  }, [currentPage, totalPages]);

  const clearFilters = () => {
    setSearchQuery("");
    setSelectedRole("");
  };

  const onDelete = async (id: number) => {
    if (!window.confirm(DELETE_CONFIRM)) return;
    try {
      await api.admin.deleteUsuario(token, id);
      toast.success("Usuario eliminado");
      await onSaved();
    } catch {
      toast.error("Ocurrió un error al procesar la solicitud");
    }
  };

  const emptyUsuariosMessage =
    filteredUsuarios.length === 0 && filtersActive
      ? "No se encontraron usuarios con los filtros aplicados."
      : undefined;

  return (
    <CrudSection
      title={variant === "digiturno" ? "Usuarios Digiturno" : "Usuarios"}
      description={
        variant === "digiturno"
          ? "Recepción, facturación y roles compartidos (ADMIN, PANTALLA)."
          : "Cuentas de acceso al Llamador de Pacientes (ADMIN y PANTALLA son compartidos)."
      }
      onNew={openCreate}
      newLabel="Nuevo usuario"
      showNew={canCreateUser}
    >
      <div className="mb-4 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
        <div className="relative w-full max-w-md flex-1">
          <AdminSearchInput
            id="usuarios-search-unified"
            value={searchQuery}
            onChange={setSearchQuery}
            placeholder="Buscar por usuario, médico o IDEMED..."
          />
        </div>
        <select
          className={`${filterInputClass()} w-full shrink-0 pl-3 pr-8 sm:w-52`}
          value={selectedRole}
          onChange={(e) => setSelectedRole(e.target.value)}
          aria-label="Filtrar por rol"
        >
          <option value="">Todos los roles</option>
          {roleOptions.map((r) => (
            <option key={r} value={r}>
              {formatRolLabel(r)}
            </option>
          ))}
        </select>
        {filtersActive && (
          <button
            type="button"
            onClick={clearFilters}
            className="shrink-0 text-xs font-medium text-slate-500 hover:text-rose-600 sm:ml-1"
          >
            Limpiar filtros
          </button>
        )}
      </div>
      <EntityTable
        headers={["IDEMED", "Usuario", "Rol", "Médico", "Activo", ...actionsHeader(canEditDelete)]}
        emptyMessage={emptyUsuariosMessage}
        footer={
          <TablePaginationFooter
            currentPage={safePage}
            totalPages={totalPages}
            totalFiltered={totalFiltered}
            startItem={startItem}
            endItem={endItem}
            onPrevious={() => setCurrentPage((p) => Math.max(1, p - 1))}
            onNext={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
          />
        }
        rows={pageItems.map((u) => [
          u.idemed ?? "",
          u.username,
<<<<<<< HEAD
          usuarioRolBadge(u.rol, variant),
          variant === "digiturno" ? "—" : medicos.find((m) => m.id === u.medico_id)?.nombre ?? "-",
=======
          u.rol,
          u.medico_nombre ?? "-",
>>>>>>> master
          u.activo ? "Sí" : "No",
          ...actionsCell(canEditDelete, `actions-${u.id}`, () => openEdit(u), () => onDelete(u.id)),
        ])}
      />
      <Modal
        open={createOpen}
        title="Nuevo usuario"
        onClose={() => setCreateOpen(false)}
        onSubmit={onCreate}
        submitLabel="Crear"
      >
        <FieldLabel>
          Usuario
          <input className={inputClass()} placeholder="Usuario" value={username} onChange={(e) => setUsername(e.target.value)} required />
        </FieldLabel>
        <FieldLabel>
          Contraseña
          <input
            type="password"
            className={inputClass()}
            placeholder="Contraseña"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={6}
          />
        </FieldLabel>
        <FieldLabel>
          Rol
          <select
            className={inputClass()}
            value={rol}
            onChange={(e) => setRol(e.target.value as UsuarioRol)}
          >
            {variant === "llamador" ? (
              <>
                <option value="MEDICO">MEDICO</option>
                <option value="PANTALLA">PANTALLA (Compartido)</option>
                <option value="GESTOR">GESTOR</option>
                <option value="ADMIN">ADMIN (Compartido)</option>
              </>
            ) : (
              <>
                <option value="RECEPCION">RECEPCION</option>
                <option value="FACTURACION">FACTURACION</option>
                <option value="ADMIN">ADMIN (Compartido)</option>
                <option value="PANTALLA">PANTALLA (Compartido)</option>
              </>
            )}
          </select>
        </FieldLabel>
        {variant === "llamador" && rol === "MEDICO" && (
          <FieldLabel>
            Nombre del médico
            <input
              className={inputClass()}
              placeholder="Ej. JUAN PEREZ GOMEZ"
              value={medicoNombre}
              onChange={(e) => setMedicoNombre(e.target.value)}
              required
            />
          </FieldLabel>
        )}
        {createError && <p className="text-sm text-red-600">{createError}</p>}
      </Modal>
      <Modal open={!!edit} title="Editar usuario" onClose={() => setEdit(null)} onSubmit={onUpdate} saving={saving}>
        <FieldLabel>
          Usuario
          <input className={inputClass()} value={editUsername} onChange={(e) => setEditUsername(e.target.value)} required />
        </FieldLabel>
        <FieldLabel>
          Nueva contraseña (opcional)
          <input type="password" className={inputClass()} value={editPassword} onChange={(e) => setEditPassword(e.target.value)} minLength={6} placeholder="Dejar vacío para no cambiar" />
        </FieldLabel>
        <FieldLabel>
          Rol
          <select
            className={inputClass()}
            value={editRol}
            onChange={(e) => setEditRol(e.target.value as UsuarioRol)}
          >
            {variant === "llamador" ? (
              <>
                <option value="MEDICO">MEDICO</option>
                <option value="PANTALLA">PANTALLA (Compartido)</option>
                <option value="GESTOR">GESTOR</option>
                <option value="ADMIN">ADMIN (Compartido)</option>
              </>
            ) : (
              <>
                <option value="RECEPCION">RECEPCION</option>
                <option value="FACTURACION">FACTURACION</option>
                <option value="ADMIN">ADMIN (Compartido)</option>
                <option value="PANTALLA">PANTALLA (Compartido)</option>
              </>
            )}
          </select>
        </FieldLabel>
        {variant === "llamador" && editRol === "MEDICO" && (
          <FieldLabel>
            Nombre del médico
            <input
              className={inputClass()}
              placeholder="Ej. JUAN PEREZ GOMEZ"
              value={editMedicoNombre}
              onChange={(e) => setEditMedicoNombre(e.target.value)}
              required
            />
          </FieldLabel>
        )}
        <ToggleSwitch checked={editActivo} onChange={setEditActivo} label="Estado" />
        {formError && <p className="text-sm text-red-600">{formError}</p>}
      </Modal>
    </CrudSection>
  );
}

function EntityTable({
  headers,
  rows,
  emptyMessage,
  footer,
}: {
  headers: string[];
  rows: (string | number | ReactNode)[][];
  emptyMessage?: string;
  footer?: ReactNode;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50/80 text-slate-600">
            <tr>
              {headers.map((h) => (
                <th key={h || "actions"} className="px-4 py-3.5 text-left font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="text-slate-800">
            {rows.length === 0 && emptyMessage ? (
              <tr>
                <td colSpan={headers.length} className="px-4 py-10 text-center text-slate-500">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              rows.map((row, i) => (
                <tr
                  key={i}
                  className="border-b border-gray-100 transition-colors last:border-0 hover:bg-slate-50/50"
                >
                  {row.map((cell, j) => (
                    <td key={j} className="px-4 py-3">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      {footer}
    </div>
  );
}
