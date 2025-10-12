import * as XLSX from "xlsx"
import type {
  NursePublic,
  PreviousShiftPublic,
  ScheduleWithAssignments,
  ShiftType,
} from "@/client"

interface ExportScheduleParams {
  schedule: ScheduleWithAssignments
  nurses: NursePublic[]
  lastDaysShifts?: PreviousShiftPublic[]
}

export function exportScheduleToExcel({
  schedule,
  nurses,
  lastDaysShifts,
}: ExportScheduleParams) {
  // 이전달 마지막 5일 날짜 계산
  const prevMonthLastDays: number[] = []
  const prevMonth = schedule.month === 1 ? 12 : schedule.month - 1
  const prevYear = schedule.month === 1 ? schedule.year - 1 : schedule.year
  const daysInPrevMonth = new Date(prevYear, prevMonth, 0).getDate()

  for (let i = 4; i >= 0; i--) {
    prevMonthLastDays.push(daysInPrevMonth - i)
  }

  // 이전달 마지막 5일 근무 데이터 처리
  const lastDaysAssignments: Record<string, Record<string, ShiftType>> = {}
  lastDaysShifts?.forEach((shift) => {
    const nurseId = shift.nurse_id
    const shiftDate = new Date(shift.shift_date)
    const day = shiftDate.getDate().toString()
    if (!lastDaysAssignments[nurseId]) {
      lastDaysAssignments[nurseId] = {}
    }
    lastDaysAssignments[nurseId][day] = shift.shift_type
  })

  // 현재달 날짜 수
  const daysInMonth = new Date(schedule.year, schedule.month, 0).getDate()

  // 간호사별 날짜별 근무 배정
  const nurseAssignments: Record<string, Record<string, ShiftType>> = {}
  schedule.assignments.forEach((assignment) => {
    const nurseId = assignment.nurse_id
    const date = new Date(assignment.assignment_date).getDate().toString()
    if (!nurseAssignments[nurseId]) {
      nurseAssignments[nurseId] = {}
    }
    nurseAssignments[nurseId][date] = assignment.shift_type
  })

  // 간호사를 경력순으로 정렬
  const sortedNurses = [...nurses].sort((a, b) => {
    if (b.experience !== a.experience) {
      return b.experience - a.experience
    }
    return a.name.localeCompare(b.name)
  })

  // Excel 데이터 생성
  const data: any[][] = []

  // 헤더 행 1: 월 표시
  const monthHeaderRow = ["간호사명", "팀", "경력"]
  // 이전달 표시
  for (let i = 0; i < prevMonthLastDays.length; i++) {
    monthHeaderRow.push(`${prevMonth}월`)
  }
  // 현재달 표시
  for (let i = 0; i < daysInMonth; i++) {
    monthHeaderRow.push(`${schedule.month}월`)
  }
  data.push(monthHeaderRow)

  // 헤더 행 2: 날짜
  const dateHeaderRow = ["", "", ""]
  // 이전달 마지막 5일
  prevMonthLastDays.forEach((date) => {
    dateHeaderRow.push(date.toString())
  })
  // 현재달 날짜
  for (let i = 1; i <= daysInMonth; i++) {
    dateHeaderRow.push(i.toString())
  }
  data.push(dateHeaderRow)

  // 간호사별 데이터 행
  sortedNurses.forEach((nurse) => {
    const row = [nurse.name, nurse.team, `${nurse.experience}년차`]

    // 이전달 마지막 5일 근무
    prevMonthLastDays.forEach((date) => {
      const shiftType = lastDaysAssignments[nurse.id]?.[date.toString()]
      row.push(shiftType || "-")
    })

    // 현재달 근무
    for (let i = 1; i <= daysInMonth; i++) {
      const shiftType = nurseAssignments[nurse.id]?.[i.toString()]
      row.push(shiftType || "-")
    }

    data.push(row)
  })

  // 통계 행 추가 (빈 행 후)
  data.push([]) // 빈 행
  data.push(["간호사별 근무 통계"])
  data.push([
    "간호사명",
    "팀",
    "경력",
    "주간(D)",
    "오후(E)",
    "밤(N)",
    "휴무(O)",
    "총 근무일",
  ])

  sortedNurses.forEach((nurse) => {
    const stats = { D: 0, E: 0, N: 0, O: 0 }
    schedule.assignments.forEach((assignment) => {
      if (assignment.nurse_id === nurse.id) {
        stats[assignment.shift_type]++
      }
    })
    const totalWorkDays = stats.D + stats.E + stats.N

    data.push([
      nurse.name,
      nurse.team,
      `${nurse.experience}년차`,
      stats.D,
      stats.E,
      stats.N,
      stats.O,
      totalWorkDays,
    ])
  })

  // 워크북 생성
  const worksheet = XLSX.utils.aoa_to_sheet(data)
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(
    workbook,
    worksheet,
    `${schedule.month}월 근무표`,
  )

  // 열 너비 설정
  const columnWidths = [
    { wch: 12 }, // 간호사명
    { wch: 8 }, // 팀
    { wch: 8 }, // 경력
  ]
  // 날짜 열들은 좁게
  for (let i = 0; i < prevMonthLastDays.length + daysInMonth; i++) {
    columnWidths.push({ wch: 4 })
  }
  worksheet["!cols"] = columnWidths

  // 파일 다운로드
  const fileName = `근무표_${schedule.year}년_${schedule.month}월.xlsx`
  XLSX.writeFile(workbook, fileName)
}

/**
 * 편집 모드용: localAssignments Map을 받아서 엑셀로 Export
 */
interface ExportEditableScheduleParams {
  schedule: ScheduleWithAssignments
  nurses: NursePublic[]
  localAssignments: Map<
    string,
    { nurse_id: string; assignment_date: string; shift_type: ShiftType }
  >
  lastDaysShifts?: PreviousShiftPublic[]
}

export function exportEditableScheduleToExcel({
  schedule,
  nurses,
  localAssignments,
  lastDaysShifts,
}: ExportEditableScheduleParams) {
  // 이전달 마지막 5일 날짜 계산
  const prevMonthLastDays: number[] = []
  const prevMonth = schedule.month === 1 ? 12 : schedule.month - 1
  const prevYear = schedule.month === 1 ? schedule.year - 1 : schedule.year
  const daysInPrevMonth = new Date(prevYear, prevMonth, 0).getDate()

  for (let i = 4; i >= 0; i--) {
    prevMonthLastDays.push(daysInPrevMonth - i)
  }

  // 이전달 마지막 5일 근무 데이터 처리
  const lastDaysAssignments: Record<string, Record<string, ShiftType>> = {}
  lastDaysShifts?.forEach((shift) => {
    const nurseId = shift.nurse_id
    const shiftDate = new Date(shift.shift_date)
    const day = shiftDate.getDate().toString()
    if (!lastDaysAssignments[nurseId]) {
      lastDaysAssignments[nurseId] = {}
    }
    lastDaysAssignments[nurseId][day] = shift.shift_type
  })

  // 현재달 날짜 수
  const daysInMonth = new Date(schedule.year, schedule.month, 0).getDate()

  // localAssignments를 간호사별/날짜별로 구조화
  const nurseAssignments: Record<string, Record<string, ShiftType>> = {}
  localAssignments.forEach((assignment) => {
    const nurseId = assignment.nurse_id
    const date = new Date(assignment.assignment_date).getDate().toString()
    if (!nurseAssignments[nurseId]) {
      nurseAssignments[nurseId] = {}
    }
    nurseAssignments[nurseId][date] = assignment.shift_type
  })

  // 간호사를 경력순으로 정렬
  const sortedNurses = [...nurses].sort((a, b) => {
    if (b.experience !== a.experience) {
      return b.experience - a.experience
    }
    return a.name.localeCompare(b.name)
  })

  // Excel 데이터 생성
  const data: any[][] = []

  // 헤더 행 1: 월 표시
  const monthHeaderRow = ["간호사명", "팀", "경력"]
  // 이전달 표시
  for (let i = 0; i < prevMonthLastDays.length; i++) {
    monthHeaderRow.push(`${prevMonth}월`)
  }
  // 현재달 표시
  for (let i = 0; i < daysInMonth; i++) {
    monthHeaderRow.push(`${schedule.month}월`)
  }
  data.push(monthHeaderRow)

  // 헤더 행 2: 날짜
  const dateHeaderRow = ["", "", ""]
  // 이전달 마지막 5일
  prevMonthLastDays.forEach((date) => {
    dateHeaderRow.push(date.toString())
  })
  // 현재달 날짜
  for (let i = 1; i <= daysInMonth; i++) {
    dateHeaderRow.push(i.toString())
  }
  data.push(dateHeaderRow)

  // 간호사별 데이터 행
  sortedNurses.forEach((nurse) => {
    const row = [nurse.name, nurse.team, `${nurse.experience}년차`]

    // 이전달 마지막 5일 근무
    prevMonthLastDays.forEach((date) => {
      const shiftType = lastDaysAssignments[nurse.id]?.[date.toString()]
      row.push(shiftType || "-")
    })

    // 현재달 근무
    for (let i = 1; i <= daysInMonth; i++) {
      const shiftType = nurseAssignments[nurse.id]?.[i.toString()]
      row.push(shiftType || "-")
    }

    data.push(row)
  })

  // 통계 행 추가 (빈 행 후)
  data.push([]) // 빈 행
  data.push(["간호사별 근무 통계"])
  data.push([
    "간호사명",
    "팀",
    "경력",
    "주간(D)",
    "오후(E)",
    "밤(N)",
    "휴무(O)",
    "총 근무일",
  ])

  sortedNurses.forEach((nurse) => {
    const stats = { D: 0, E: 0, N: 0, O: 0 }
    localAssignments.forEach((assignment) => {
      if (assignment.nurse_id === nurse.id) {
        stats[assignment.shift_type]++
      }
    })
    const totalWorkDays = stats.D + stats.E + stats.N

    data.push([
      nurse.name,
      nurse.team,
      `${nurse.experience}년차`,
      stats.D,
      stats.E,
      stats.N,
      stats.O,
      totalWorkDays,
    ])
  })

  // 워크북 생성
  const worksheet = XLSX.utils.aoa_to_sheet(data)
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(
    workbook,
    worksheet,
    `${schedule.month}월 근무표`,
  )

  // 열 너비 설정
  const columnWidths = [
    { wch: 12 }, // 간호사명
    { wch: 8 }, // 팀
    { wch: 8 }, // 경력
  ]
  // 날짜 열들은 좁게
  for (let i = 0; i < prevMonthLastDays.length + daysInMonth; i++) {
    columnWidths.push({ wch: 4 })
  }
  worksheet["!cols"] = columnWidths

  // 파일 다운로드
  const fileName = `근무표_${schedule.year}년_${schedule.month}월_편집본.xlsx`
  XLSX.writeFile(workbook, fileName)
}
