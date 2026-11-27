"use client";

import { useEffect, useState } from "react";
import { CalendarOff, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, FormField, inputClassName } from "@/components/forms/form-field";
import { ApiError, apiFetch } from "@/lib/api-client";
import { formatDateTimePtBr } from "@/lib/date-format";

type ScheduleBlockItem = {
  id: string;
  doctorId: string | null;
  doctorName: string | null;
  scope: "CLINIC" | "DOCTOR";
  startDatetime: string;
  endDatetime: string;
  reason: string;
};

type AffectedAppointment = {
  id: string;
  startDatetime: string;
  patientName: string;
  doctorName: string;
};

export function ScheduleBlocksSection() {
  const [blocks, setBlocks] = useState<ScheduleBlockItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [startDatetime, setStartDatetime] = useState("");
  const [endDatetime, setEndDatetime] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [affected, setAffected] = useState<AffectedAppointment[]>([]);

  useEffect(() => {
    const controller = new AbortController();
    void apiFetch<{ items: ScheduleBlockItem[] }>("/availability/blocks", {
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted) setBlocks(res.items);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof ApiError
              ? err.message
              : "Não foi possível carregar os bloqueios.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, []);

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setError(null);
    setNotice(null);
    setAffected([]);

    const start = new Date(startDatetime);
    const end = new Date(endDatetime);
    if (
      !startDatetime ||
      !endDatetime ||
      Number.isNaN(start.getTime()) ||
      Number.isNaN(end.getTime()) ||
      end <= start
    ) {
      setError("Informe um intervalo válido (fim posterior ao início).");
      return;
    }
    if (reason.trim().length < 3) {
      setError("Informe o motivo do bloqueio (mínimo 3 caracteres).");
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch<{
        block: ScheduleBlockItem;
        affectedAppointments: AffectedAppointment[];
      }>("/availability/blocks", {
        method: "POST",
        body: JSON.stringify({
          startDatetime: start.toISOString(),
          endDatetime: end.toISOString(),
          reason: reason.trim(),
        }),
      });
      setBlocks((prev) =>
        [...prev, res.block].sort((a, b) =>
          a.startDatetime.localeCompare(b.startDatetime),
        ),
      );
      setAffected(res.affectedAppointments);
      setStartDatetime("");
      setEndDatetime("");
      setReason("");
      setNotice(
        res.affectedAppointments.length > 0
          ? `Bloqueio registrado. Atenção: existem ${res.affectedAppointments.length} consulta(s) já agendada(s) neste período — nenhuma foi cancelada automaticamente.`
          : "Bloqueio registrado. As vagas livres neste período foram ocultadas automaticamente.",
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível registrar o bloqueio.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    if (deletingId) return;
    setDeletingId(id);
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/availability/blocks/${id}`, { method: "DELETE" });
      setBlocks((prev) => prev.filter((b) => b.id !== id));
      setNotice("Bloqueio removido.");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Não foi possível remover o bloqueio.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
      <div className="flex items-center gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
          <CalendarOff className="size-5" />
        </div>
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Bloqueios pontuais, férias e feriados
          </h2>
          <p className="text-xs text-slate-500">
            Bloqueie dias ou horários específicos. Vagas bloqueadas deixam de
            aparecer aos pacientes; consultas já agendadas nunca são canceladas
            automaticamente.
          </p>
        </div>
      </div>

      {error && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="success">{notice}</Alert>}

      {affected.length > 0 && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
          <p className="font-semibold">
            Consultas já existentes no intervalo (Combine/remarque manualmente):
          </p>
          <ul className="list-disc space-y-1 pl-4">
            {affected.map((a) => (
              <li key={a.id}>
                {formatDateTimePtBr(a.startDatetime)} — {a.patientName}
              </li>
            ))}
          </ul>
        </div>
      )}

      <form onSubmit={handleCreate} className="space-y-3 rounded-xl bg-slate-50 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField id="block-start" label="Início do bloqueio">
            <input
              id="block-start"
              type="datetime-local"
              required
              className={inputClassName}
              value={startDatetime}
              onChange={(e) => setStartDatetime(e.target.value)}
            />
          </FormField>
          <FormField id="block-end" label="Fim do bloqueio">
            <input
              id="block-end"
              type="datetime-local"
              required
              className={inputClassName}
              value={endDatetime}
              onChange={(e) => setEndDatetime(e.target.value)}
            />
          </FormField>
        </div>
        <FormField id="block-reason" label="Motivo (ex.: férias, congresso, consulta médica)">
          <input
            id="block-reason"
            required
            maxLength={200}
            className={inputClassName}
            placeholder="Informe o motivo do bloqueio"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </FormField>
        <div className="flex justify-end">
          <Button type="submit" disabled={saving}>
            {saving ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Plus className="size-4" />
            )}
            Adicionar bloqueio
          </Button>
        </div>
      </form>

      {loading ? (
        <p className="text-xs text-slate-500">Carregando bloqueios...</p>
      ) : blocks.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-500">
          Nenhum bloqueio pontual ou feriado cadastrado.
        </p>
      ) : (
        <ul className="space-y-2">
          {blocks.map((block) => (
            <li
              key={block.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-sm"
            >
              <div>
                <p className="font-medium text-slate-900">
                  {block.reason}{" "}
                  <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                    {block.scope === "CLINIC"
                      ? "Feriado / clínica"
                      : "Agenda do profissional"}
                  </span>
                </p>
                <p className="text-xs text-slate-500">
                  {formatDateTimePtBr(block.startDatetime)} até{" "}
                  {formatDateTimePtBr(block.endDatetime)}
                </p>
              </div>
              {block.scope === "DOCTOR" && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-destructive hover:text-destructive"
                  disabled={deletingId === block.id}
                  onClick={() => void handleDelete(block.id)}
                >
                  {deletingId === block.id ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Trash2 className="size-4" />
                  )}
                  Remover
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
