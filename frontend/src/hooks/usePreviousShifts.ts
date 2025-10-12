import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  type ApiError,
  type BulkPreviousShiftCreate,
  type PreviousShiftsPublic,
  PreviousShiftsService,
} from "@/client"
import { handleError } from "@/utils"

// 이전 근무 기록 목록 조회
export const usePreviousShifts = (params: { year: number; month: number }) => {
  return useQuery<PreviousShiftsPublic, Error>({
    queryKey: ["previous-shifts", params],
    queryFn: () => PreviousShiftsService.readPreviousShifts(params),
    enabled: !!(params.year && params.month),
  })
}

// 스케줄에서 이전 근무 기록 가져오기
export const useImportFromSchedule = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (scheduleId: string) =>
      PreviousShiftsService.importFromSchedule({ scheduleId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["previous-shifts"] })
    },
    onError: (err: ApiError) => {
      handleError(err)
    },
  })
}

// 이전 근무 기록 일괄 생성
export const useBulkCreatePreviousShifts = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (data: BulkPreviousShiftCreate) =>
      PreviousShiftsService.bulkCreatePreviousShifts({ requestBody: data }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["previous-shifts"] })
    },
    onError: (err: ApiError) => {
      handleError(err)
    },
  })
}

// 이전 달의 마지막 N일 근무 기록 조회
export const useReadLastDaysShifts = (params: {
  year: number
  month: number
  days?: number
}) => {
  return useQuery<PreviousShiftsPublic, Error>({
    queryKey: ["previous-shifts", "last-days", params],
    queryFn: () => PreviousShiftsService.readLastDaysShifts(params),
    enabled: !!(params.year && params.month),
  })
}

// 월별 이전 근무 기록 일괄 삭제
export const useDeleteMonthPreviousShifts = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (params: { year: number; month: number }) =>
      PreviousShiftsService.deleteMonthPreviousShifts(params),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["previous-shifts"] })
    },
    onError: (err: ApiError) => {
      handleError(err)
    },
  })
}

// CSV 파일로 이전 근무 기록 업로드
export const useUploadPreviousShiftsCsv = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      year,
      month,
      file,
    }: {
      year: number
      month: number
      file: File
    }) => {
      return PreviousShiftsService.uploadPreviousShiftsCsv({
        year,
        month,
        formData: { file },
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["previous-shifts"] })
    },
    onError: (err: ApiError) => {
      handleError(err)
    },
  })
}
