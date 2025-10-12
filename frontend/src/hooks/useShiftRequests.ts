import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  type ApiError,
  type BulkShiftRequestCreate,
  type ShiftRequestCreate,
  type ShiftRequestsPublic,
  ShiftRequestsService,
} from "@/client"
import { handleError } from "@/utils"

// 희망 근무 요청 목록 조회
export const useShiftRequests = (params: {
  year: number
  month: number
  nurseId?: string
}) => {
  return useQuery<ShiftRequestsPublic, Error>({
    queryKey: ["shift-requests", params],
    queryFn: () => ShiftRequestsService.readShiftRequests(params),
    enabled: !!(params.year && params.month),
  })
}

// 희망 근무 요청 생성
export const useCreateShiftRequest = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (data: ShiftRequestCreate) =>
      ShiftRequestsService.createShiftRequest({ requestBody: data }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["shift-requests"] })
    },
    onError: (err: ApiError) => {
      handleError(err)
    },
  })
}

// 희망 근무 요청 일괄 생성
export const useBulkCreateShiftRequests = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (data: BulkShiftRequestCreate) =>
      ShiftRequestsService.bulkCreateShiftRequests({ requestBody: data }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["shift-requests"] })
    },
    onError: (err: ApiError) => {
      handleError(err)
    },
  })
}

// 희망 근무 요청 삭제
export const useDeleteShiftRequest = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (requestId: string) =>
      ShiftRequestsService.deleteShiftRequest({ requestId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["shift-requests"] })
    },
    onError: (err: ApiError) => {
      handleError(err)
    },
  })
}

// 월별 희망 근무 요청 일괄 삭제
export const useDeleteMonthShiftRequests = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (params: { year: number; month: number; nurseId?: string }) =>
      ShiftRequestsService.deleteMonthShiftRequests(params),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["shift-requests"] })
    },
    onError: (err: ApiError) => {
      handleError(err)
    },
  })
}

// CSV 파일로 희망 근무 요청 업로드
export const useUploadShiftRequestsCsv = () => {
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
      return ShiftRequestsService.uploadShiftRequestsCsv({
        year,
        month,
        formData: { file },
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["shift-requests"] })
    },
    onError: (err: ApiError) => {
      handleError(err)
    },
  })
}
