import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  type ApiError,
  type ScheduleGenerateRequest,
  type ScheduleStatus,
  type SchedulesPublic,
  SchedulesService,
  type ScheduleUpdate,
  type ScheduleWithAssignments,
  type ShiftType,
} from "@/client"
import { handleError } from "@/utils"

// 사용하지 않는 hooks (임시 주석 처리)
// export const useUpdateScheduleStatus = () => {
//   return {
//     mutateAsync: () => Promise.resolve(),
//     isPending: false,
//   }
// }

// 스케줄 목록 조회
export const useSchedules = (params?: {
  year?: number
  month?: number
  status?: ScheduleStatus
  skip?: number
  limit?: number
}) => {
  return useQuery<SchedulesPublic, Error>({
    queryKey: ["schedules", params],
    queryFn: () => SchedulesService.readSchedules(params),
  })
}

// 특정 스케줄 상세 조회 (배정 정보 포함)
export const useSchedule = (scheduleId: string) => {
  return useQuery<ScheduleWithAssignments, Error>({
    queryKey: ["schedules", scheduleId],
    queryFn: () => SchedulesService.readSchedule({ scheduleId }),
    enabled: !!scheduleId,
  })
}

// 스케줄 생성
export const useGenerateSchedule = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (data: ScheduleGenerateRequest) =>
      SchedulesService.generateSchedule({ requestBody: data }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["schedules"] })
    },
    onError: (err: ApiError) => {
      handleError(err)
    },
  })
}

// 스케줄 상태 변경
export const useUpdateScheduleStatus = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      scheduleId,
      data,
    }: {
      scheduleId: string
      data: ScheduleUpdate
    }) =>
      SchedulesService.updateScheduleStatus({ scheduleId, requestBody: data }),
    onSuccess: (_, { scheduleId }) => {
      queryClient.invalidateQueries({ queryKey: ["schedules"] })
      queryClient.invalidateQueries({ queryKey: ["schedules", scheduleId] })
    },
    onError: (err: ApiError) => {
      handleError(err)
    },
  })
}

// 스케줄 삭제
export const useDeleteSchedule = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (scheduleId: string) =>
      SchedulesService.deleteSchedule({ scheduleId }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["schedules"] })
    },
    onError: (err: ApiError) => {
      handleError(err)
    },
  })
}

// 스케줄 통계 조회
export const useScheduleStatistics = (scheduleId: string) => {
  return useQuery({
    queryKey: ["schedules", scheduleId, "statistics"],
    queryFn: () => SchedulesService.getScheduleStatistics({ scheduleId }),
    enabled: !!scheduleId,
  })
}

// 스케줄링 제약 조건 검증
export const useValidateConstraints = (year: number, month: number) => {
  return useQuery({
    queryKey: ["schedules", "validate", year, month],
    queryFn: () => SchedulesService.validateConstraints({ year, month }),
    enabled: !!(year && month),
  })
}

// 특정 간호사의 스케줄 조회
export const useNurseSchedule = (scheduleId: string, nurseId: string) => {
  return useQuery({
    queryKey: ["schedules", scheduleId, "nurses", nurseId],
    queryFn: () => SchedulesService.getNurseSchedule({ scheduleId, nurseId }),
    enabled: !!(scheduleId && nurseId),
  })
}

// 벌크 근무 배정 수정
export const useBulkUpdateAssignments = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      scheduleId,
      updates,
    }: {
      scheduleId: string
      updates: Array<{
        nurse_id: string
        assignment_date: string
        shift_type: ShiftType
      }>
    }) =>
      SchedulesService.bulkUpdateAssignments({
        scheduleId,
        requestBody: { updates },
      }),
    onSuccess: (_, { scheduleId }) => {
      queryClient.invalidateQueries({ queryKey: ["schedules"] })
      queryClient.invalidateQueries({ queryKey: ["schedules", scheduleId] })
    },
    onError: (err: ApiError) => {
      handleError(err)
    },
  })
}

// 스케줄 검증
export const useValidateSchedule = (scheduleId: string) => {
  return useQuery({
    queryKey: ["schedules", scheduleId, "validate"],
    queryFn: () => SchedulesService.validateSchedule({ scheduleId }),
    enabled: false, // 수동으로 호출
  })
}
