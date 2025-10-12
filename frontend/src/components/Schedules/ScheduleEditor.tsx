import { VStack } from "@chakra-ui/react"
import { useEffect, useMemo, useRef, useState } from "react"
import type {
  AssignmentUpdateItem,
  NursePublic,
  PreviousShiftPublic,
  ScheduleValidationResult,
  ScheduleWithAssignments,
  ShiftType,
} from "@/client"
import { SchedulesService } from "@/client"
import { toaster } from "@/components/ui/toaster"
import { exportEditableScheduleToExcel } from "@/utils/exportScheduleToExcel"
import { importScheduleFromExcel } from "@/utils/importScheduleFromExcel"
import { EditableScheduleTable } from "./EditableScheduleTable"
import { EditToolbar } from "./EditToolbar"
import { ValidationResult } from "./ValidationResult"

interface ScheduleEditorProps {
  schedule: ScheduleWithAssignments
  nurses: NursePublic[]
  lastDaysShifts: PreviousShiftPublic[]
  shiftRequestsByDate: Record<
    string,
    Array<{ nurseName: string; nurseId: string; shiftType: ShiftType }>
  >
  onSave: (updates: AssignmentUpdateItem[]) => Promise<void>
  onCancel: () => void
}

export function ScheduleEditor({
  schedule,
  nurses,
  lastDaysShifts,
  shiftRequestsByDate,
  onSave,
  onCancel,
}: ScheduleEditorProps) {
  // 원본 배정 데이터를 Map으로 변환
  const originalAssignments = useMemo(() => {
    const map = new Map<
      string,
      { nurse_id: string; assignment_date: string; shift_type: ShiftType }
    >()
    schedule.assignments.forEach((assignment) => {
      const date = new Date(assignment.assignment_date).getDate().toString()
      const key = `${assignment.nurse_id}:${date}`
      map.set(key, {
        nurse_id: assignment.nurse_id,
        assignment_date: assignment.assignment_date,
        shift_type: assignment.shift_type,
      })
    })
    return map
  }, [schedule.assignments])

  // 편집 중인 로컬 배정 데이터
  const [localAssignments, setLocalAssignments] = useState<
    Map<
      string,
      { nurse_id: string; assignment_date: string; shift_type: ShiftType }
    >
  >(new Map(originalAssignments))

  // 선택된 셀들
  const [selectedCells, setSelectedCells] = useState<Set<string>>(new Set())

  // 마지막 선택된 셀 (Shift 범위 선택용)
  const [lastSelectedCell, setLastSelectedCell] = useState<{
    nurseId: string
    date: string
  } | null>(null)

  // 클립보드 (복사된 근무 정보)
  const [clipboard, setClipboard] = useState<
    Array<{ offset: number; shiftType: ShiftType }>
  >([])

  // 저장 중 상태
  const [isSaving, setIsSaving] = useState(false)

  // 검증 중 상태 및 결과
  const [isValidating, setIsValidating] = useState(false)
  const [validationResult, setValidationResult] =
    useState<ScheduleValidationResult | null>(null)

  // 파일 input ref (Import용)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // 변경된 셀들 계산
  const changedCells = useMemo(() => {
    const changed = new Set<string>()

    // 수정되거나 추가된 배정 확인
    localAssignments.forEach((local, key) => {
      const original = originalAssignments.get(key)
      if (!original || original.shift_type !== local.shift_type) {
        changed.add(key)
      }
    })

    // 삭제된 배정 확인
    originalAssignments.forEach((_, key) => {
      if (!localAssignments.has(key)) {
        changed.add(key)
      }
    })

    return changed
  }, [localAssignments, originalAssignments])

  const hasChanges = changedCells.size > 0

  // 이전달 마지막 5일 데이터 처리
  const { lastDaysAssignments, prevMonthLastDays } = useMemo(() => {
    const assignments: Record<string, Record<string, ShiftType>> = {}
    lastDaysShifts.forEach((shift) => {
      const nurseId = shift.nurse_id
      const shiftDate = new Date(shift.shift_date)
      const day = shiftDate.getDate().toString()
      if (!assignments[nurseId]) {
        assignments[nurseId] = {}
      }
      assignments[nurseId][day] = shift.shift_type
    })

    const prevMonth = schedule.month === 1 ? 12 : schedule.month - 1
    const prevYear = schedule.month === 1 ? schedule.year - 1 : schedule.year
    const daysInPrevMonth = new Date(prevYear, prevMonth, 0).getDate()
    const lastDays: number[] = []
    for (let i = 4; i >= 0; i--) {
      lastDays.push(daysInPrevMonth - i)
    }

    return { lastDaysAssignments: assignments, prevMonthLastDays: lastDays }
  }, [lastDaysShifts, schedule.month, schedule.year])

  // Helper: 날짜 문자열을 YYYY-MM-DD 형식으로 변환
  const formatDate = (dateStr: string): string => {
    const date = Number.parseInt(dateStr, 10)
    return `${schedule.year}-${String(schedule.month).padStart(2, "0")}-${String(date).padStart(2, "0")}`
  }

  // 셀 클릭 핸들러
  const handleCellClick = (
    nurseId: string,
    date: string,
    event: React.MouseEvent,
  ) => {
    const cellKey = `${nurseId}:${date}`

    if (event.shiftKey && lastSelectedCell) {
      // Shift 클릭: 범위 선택 (동일 간호사만)
      if (lastSelectedCell.nurseId === nurseId) {
        const startDate = Number.parseInt(lastSelectedCell.date, 10)
        const endDate = Number.parseInt(date, 10)
        const [min, max] =
          startDate <= endDate ? [startDate, endDate] : [endDate, startDate]

        const newSelection = new Set(selectedCells)
        for (let d = min; d <= max; d++) {
          newSelection.add(`${nurseId}:${d}`)
        }
        setSelectedCells(newSelection)
      }
    } else if (event.ctrlKey || event.metaKey) {
      // Ctrl/Cmd 클릭: 토글 선택
      const newSelection = new Set(selectedCells)
      if (newSelection.has(cellKey)) {
        newSelection.delete(cellKey)
      } else {
        newSelection.add(cellKey)
      }
      setSelectedCells(newSelection)
    } else {
      // 일반 클릭: 단일 선택
      setSelectedCells(new Set([cellKey]))
    }

    setLastSelectedCell({ nurseId, date })
  }

  // 복사 핸들러
  const handleCopy = () => {
    if (selectedCells.size === 0) return

    // 선택된 셀들을 날짜순으로 정렬
    const selectedArray = Array.from(selectedCells)
    const sortedByDate = selectedArray
      .map((key) => {
        const [nurseId, date] = key.split(":")
        const assignment = localAssignments.get(key)
        return {
          nurseId,
          date: Number.parseInt(date, 10),
          shiftType: assignment?.shift_type || ("O" as ShiftType),
        }
      })
      .sort((a, b) => a.date - b.date)

    // 첫 번째 날짜를 기준으로 offset 계산
    const baseDate = sortedByDate[0].date
    const clipboardData = sortedByDate.map((item) => ({
      offset: item.date - baseDate,
      shiftType: item.shiftType,
    }))

    setClipboard(clipboardData)
    toaster.create({
      title: "복사됨",
      description: `${clipboardData.length}개 셀이 복사되었습니다.`,
      type: "success",
      duration: 2000,
    })
  }

  // 붙여넣기 핸들러
  const handlePaste = () => {
    if (clipboard.length === 0 || selectedCells.size !== 1) return

    const targetCell = Array.from(selectedCells)[0]
    const [targetNurseId, targetDateStr] = targetCell.split(":")
    const targetDate = Number.parseInt(targetDateStr, 10)

    const newAssignments = new Map(localAssignments)
    const daysInMonth = new Date(schedule.year, schedule.month, 0).getDate()

    clipboard.forEach(({ offset, shiftType }) => {
      const date = targetDate + offset
      if (date >= 1 && date <= daysInMonth) {
        const key = `${targetNurseId}:${date}`
        newAssignments.set(key, {
          nurse_id: targetNurseId,
          assignment_date: formatDate(date.toString()),
          shift_type: shiftType,
        })
      }
    })

    setLocalAssignments(newAssignments)
    toaster.create({
      title: "붙여넣기 완료",
      description: `${clipboard.length}개 셀이 붙여넣기되었습니다.`,
      type: "success",
      duration: 2000,
    })
  }

  // 근무 타입 변경 핸들러
  const handleChangeShiftType = (shiftType: ShiftType) => {
    if (selectedCells.size === 0) return

    const newAssignments = new Map(localAssignments)
    selectedCells.forEach((cellKey) => {
      const [nurseId, date] = cellKey.split(":")
      newAssignments.set(cellKey, {
        nurse_id: nurseId,
        assignment_date: formatDate(date),
        shift_type: shiftType,
      })
    })

    setLocalAssignments(newAssignments)
    toaster.create({
      title: "근무 타입 변경",
      description: `${selectedCells.size}개 셀이 ${shiftType}로 변경되었습니다.`,
      type: "success",
      duration: 2000,
    })
  }

  // 삭제 핸들러
  const handleDelete = () => {
    if (selectedCells.size === 0) return

    const newAssignments = new Map(localAssignments)
    selectedCells.forEach((cellKey) => {
      newAssignments.delete(cellKey)
    })

    setLocalAssignments(newAssignments)
    setSelectedCells(new Set())
    toaster.create({
      title: "삭제 완료",
      description: `${selectedCells.size}개 셀이 삭제되었습니다.`,
      type: "success",
      duration: 2000,
    })
  }

  // 저장 핸들러
  const handleSave = async () => {
    if (!hasChanges) return

    // 변경된 배정들만 추출
    const updates: AssignmentUpdateItem[] = []

    localAssignments.forEach((local, key) => {
      const original = originalAssignments.get(key)
      if (!original || original.shift_type !== local.shift_type) {
        updates.push({
          nurse_id: local.nurse_id,
          assignment_date: local.assignment_date,
          shift_type: local.shift_type,
        })
      }
    })

    try {
      setIsSaving(true)
      await onSave(updates)
      toaster.create({
        title: "저장 완료",
        description: `${updates.length}개 배정이 저장되었습니다.`,
        type: "success",
      })
      setSelectedCells(new Set())
    } catch (error) {
      toaster.create({
        title: "저장 실패",
        description:
          error instanceof Error
            ? error.message
            : "알 수 없는 오류가 발생했습니다.",
        type: "error",
      })
    } finally {
      setIsSaving(false)
    }
  }

  // 검증 핸들러
  const handleValidate = async () => {
    try {
      setIsValidating(true)
      const result = await SchedulesService.validateSchedule({
        scheduleId: schedule.id,
      })
      setValidationResult(result)

      if (result.is_valid) {
        toaster.create({
          title: "검증 성공",
          description: "모든 제약 조건을 만족합니다.",
          type: "success",
        })
      } else {
        toaster.create({
          title: "검증 완료",
          description: `제약 위반: 필수 ${result.hard_constraints?.length || 0}개, 권장 ${result.soft_constraints?.length || 0}개`,
          type: "warning",
        })
      }
    } catch (error) {
      toaster.create({
        title: "검증 실패",
        description:
          error instanceof Error
            ? error.message
            : "알 수 없는 오류가 발생했습니다.",
        type: "error",
      })
    } finally {
      setIsValidating(false)
    }
  }

  // 취소 핸들러
  const handleCancel = () => {
    if (hasChanges) {
      if (
        window.confirm("저장하지 않은 변경사항이 있습니다. 취소하시겠습니까?")
      ) {
        onCancel()
      }
    } else {
      onCancel()
    }
  }

  // Excel Export 핸들러
  const handleExportExcel = () => {
    exportEditableScheduleToExcel({
      schedule,
      nurses,
      localAssignments,
      lastDaysShifts,
    })
    toaster.create({
      title: "Excel 다운로드 완료",
      description: "편집 중인 근무표가 다운로드되었습니다.",
      type: "success",
      duration: 3000,
    })
  }

  // Excel Import 핸들러
  const handleImportExcel = () => {
    fileInputRef.current?.click()
  }

  const handleFileChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0]
    if (!file) return

    try {
      const result = await importScheduleFromExcel({
        file,
        nurses,
        year: schedule.year,
        month: schedule.month,
      })

      if (result.errors.length > 0) {
        toaster.create({
          title: "Import 오류",
          description: result.errors.join("\n"),
          type: "error",
          duration: 10000,
        })
        return
      }

      // localAssignments에 병합
      const newAssignments = new Map(localAssignments)
      result.assignments.forEach((assignment, key) => {
        newAssignments.set(key, assignment)
      })
      setLocalAssignments(newAssignments)

      // 성공 메시지
      let message = `${result.successCount}개 배정이 가져와졌습니다.`
      if (result.warnings.length > 0) {
        message += `\n경고: ${result.warnings.length}건`
      }

      toaster.create({
        title: "Excel 가져오기 완료",
        description: message,
        type: result.warnings.length > 0 ? "warning" : "success",
        duration: 5000,
      })

      // 경고가 있으면 콘솔에 출력
      if (result.warnings.length > 0) {
        console.warn("Import 경고:", result.warnings)
      }
    } catch (error) {
      toaster.create({
        title: "Import 실패",
        description:
          error instanceof Error
            ? error.message
            : "알 수 없는 오류가 발생했습니다.",
        type: "error",
      })
    } finally {
      // 파일 input 초기화 (같은 파일을 다시 선택할 수 있도록)
      if (fileInputRef.current) {
        fileInputRef.current.value = ""
      }
    }
  }

  // 키보드 단축키
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Input/Textarea에서는 단축키 무시
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return
      }

      if ((e.ctrlKey || e.metaKey) && e.key === "c") {
        e.preventDefault()
        handleCopy()
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "v") {
        e.preventDefault()
        handlePaste()
      }
      if (e.key === "Delete") {
        e.preventDefault()
        handleDelete()
      }
      if (e.key === "Escape") {
        e.preventDefault()
        setSelectedCells(new Set())
      }
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [handleCopy, handleDelete, handlePaste])

  return (
    <VStack gap={4} align="stretch">
      {/* Hidden file input for Excel import */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".xlsx,.xls"
        style={{ display: "none" }}
        onChange={handleFileChange}
      />

      <EditToolbar
        selectedCount={selectedCells.size}
        changedCount={changedCells.size}
        hasClipboard={clipboard.length > 0}
        hasChanges={hasChanges}
        isSaving={isSaving}
        isValidating={isValidating}
        onCopy={handleCopy}
        onPaste={handlePaste}
        onChangeShiftType={handleChangeShiftType}
        onDelete={handleDelete}
        onValidate={handleValidate}
        onSave={handleSave}
        onCancel={handleCancel}
        onExportExcel={handleExportExcel}
        onImportExcel={handleImportExcel}
      />

      {/* 검증 결과 표시 */}
      {validationResult && <ValidationResult result={validationResult} />}

      <EditableScheduleTable
        schedule={schedule}
        nurses={nurses}
        localAssignments={localAssignments}
        selectedCells={selectedCells}
        changedCells={changedCells}
        lastDaysAssignments={lastDaysAssignments}
        prevMonthLastDays={prevMonthLastDays}
        shiftRequestsByDate={shiftRequestsByDate}
        onCellClick={handleCellClick}
      />
    </VStack>
  )
}
