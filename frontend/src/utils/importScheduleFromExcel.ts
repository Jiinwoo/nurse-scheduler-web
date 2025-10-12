import * as XLSX from "xlsx"
import type { NursePublic, ShiftType } from "@/client"

interface ImportResult {
  assignments: Map<
    string,
    { nurse_id: string; assignment_date: string; shift_type: ShiftType }
  >
  errors: string[]
  warnings: string[]
  successCount: number
}

interface ImportScheduleParams {
  file: File
  nurses: NursePublic[]
  year: number
  month: number
}

/**
 * 엑셀 파일에서 근무표 데이터를 읽어서 Map으로 반환
 */
export async function importScheduleFromExcel({
  file,
  nurses,
  year,
  month,
}: ImportScheduleParams): Promise<ImportResult> {
  const errors: string[] = []
  const warnings: string[] = []
  const assignments = new Map<
    string,
    { nurse_id: string; assignment_date: string; shift_type: ShiftType }
  >()

  try {
    // 파일 읽기
    const arrayBuffer = await file.arrayBuffer()
    const workbook = XLSX.read(arrayBuffer, { type: "array" })

    // 첫 번째 시트 가져오기
    const sheetName = workbook.SheetNames[0]
    const worksheet = workbook.Sheets[sheetName]

    // 시트를 2D 배열로 변환
    const data: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1 })

    if (data.length < 3) {
      errors.push(
        "엑셀 파일 형식이 올바르지 않습니다. 최소 3행 이상이어야 합니다.",
      )
      return { assignments, errors, warnings, successCount: 0 }
    }

    // 간호사명 → nurse_id 매핑 생성
    const nurseNameToId = new Map<string, string>()
    nurses.forEach((nurse) => {
      nurseNameToId.set(nurse.name, nurse.id)
    })

    // 헤더 행 파싱 (2행: 날짜)
    const currentMonthDateIndices: number[] = []

    // 3열부터 시작 (0: 간호사명, 1: 팀, 2: 경력)
    const monthHeaderRow = data[0]
    for (let colIdx = 3; colIdx < monthHeaderRow.length; colIdx++) {
      // 이전달 데이터는 건너뛰고, 현재달 날짜만 처리
      // 1행의 월 정보를 확인하여 현재달인지 판단
      const monthCell = monthHeaderRow[colIdx]

      if (monthCell?.toString().includes(`${month}월`)) {
        currentMonthDateIndices.push(colIdx)
      }
    }

    if (currentMonthDateIndices.length === 0) {
      errors.push(`${month}월 데이터를 찾을 수 없습니다.`)
      return { assignments, errors, warnings, successCount: 0 }
    }

    // 데이터 행 파싱 (3행부터)
    for (let rowIdx = 2; rowIdx < data.length; rowIdx++) {
      const row = data[rowIdx]

      // 빈 행이나 통계 섹션은 건너뛰기
      if (!row || row.length === 0 || row[0] === "간호사별 근무 통계") {
        break
      }

      const nurseName = row[0]?.toString().trim()
      if (!nurseName) {
        continue
      }

      // 간호사명으로 nurse_id 찾기
      const nurseId = nurseNameToId.get(nurseName)
      if (!nurseId) {
        errors.push(
          `행 ${rowIdx + 1}: 간호사 "${nurseName}"을(를) 찾을 수 없습니다.`,
        )
        continue
      }

      // 현재달 날짜 데이터 파싱
      currentMonthDateIndices.forEach((colIdx, index) => {
        const date = index + 1 // 1일부터 시작
        const cellValue = row[colIdx]?.toString().trim().toUpperCase()

        if (!cellValue || cellValue === "-" || cellValue === "") {
          // 배정 없음 - 건너뛰기
          return
        }

        // 근무 타입 검증
        const validShiftTypes: ShiftType[] = ["D", "E", "N", "O"]
        if (!validShiftTypes.includes(cellValue as ShiftType)) {
          warnings.push(
            `행 ${rowIdx + 1}, ${date}일: 유효하지 않은 근무 타입 "${cellValue}" (D/E/N/O만 가능)`,
          )
          return
        }

        // assignment_date 생성 (YYYY-MM-DD 형식)
        const assignmentDate = `${year}-${String(month).padStart(2, "0")}-${String(date).padStart(2, "0")}`

        // Map에 추가
        const key = `${nurseId}:${date}`
        assignments.set(key, {
          nurse_id: nurseId,
          assignment_date: assignmentDate,
          shift_type: cellValue as ShiftType,
        })
      })
    }

    const successCount = assignments.size

    return {
      assignments,
      errors,
      warnings,
      successCount,
    }
  } catch (error) {
    errors.push(
      `파일 읽기 실패: ${error instanceof Error ? error.message : "알 수 없는 오류"}`,
    )
    return { assignments, errors, warnings, successCount: 0 }
  }
}
