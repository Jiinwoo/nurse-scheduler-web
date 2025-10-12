import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  type ApiError,
  type BulkNurseCreate,
  type NurseCreate,
  type NursePublic,
  type NursesPublic,
  NursesService,
  type NurseUpdate,
  type RoleType,
} from "@/client"
import { handleError } from "@/utils"

// 간호사 목록 조회
export const useNurses = (params?: {
  skip?: number
  limit?: number
  team?: string
  role?: RoleType
  night_possible?: boolean
  is_active?: boolean
}) => {
  return useQuery<NursesPublic, Error>({
    queryKey: ["nurses", params],
    queryFn: () => NursesService.readNurses(params),
  })
}

// 특정 간호사 조회
export const useNurse = (nurseId: string) => {
  return useQuery<NursePublic, Error>({
    queryKey: ["nurses", nurseId],
    queryFn: () => NursesService.readNurse({ nurseId }),
    enabled: !!nurseId,
  })
}

// 간호사 등록
export const useCreateNurse = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (data: NurseCreate) =>
      NursesService.createNurse({ requestBody: data }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["nurses"] })
    },
    onError: (err: ApiError) => {
      handleError(err)
    },
  })
}

// 간호사 정보 수정
export const useUpdateNurse = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({ nurseId, data }: { nurseId: string; data: NurseUpdate }) =>
      NursesService.updateNurse({ nurseId, requestBody: data }),
    onSuccess: (_, { nurseId }) => {
      queryClient.invalidateQueries({ queryKey: ["nurses"] })
      queryClient.invalidateQueries({ queryKey: ["nurses", nurseId] })
    },
    onError: (err: ApiError) => {
      handleError(err)
    },
  })
}

// 간호사 삭제
export const useDeleteNurse = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      nurseId,
      hardDelete = false,
    }: {
      nurseId: string
      hardDelete?: boolean
    }) => NursesService.deleteNurse({ nurseId, hardDelete }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["nurses"] })
    },
    onError: (err: ApiError) => {
      handleError(err)
    },
  })
}

// 간호사 일괄 등록 (JSON)
export const useBulkCreateNurses = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (data: BulkNurseCreate) =>
      NursesService.bulkCreateNurses({ requestBody: data }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["nurses"] })
    },
    onError: (err: ApiError) => {
      handleError(err)
    },
  })
}

// CSV 파일 임포트
export const useImportNurses = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (file: File) => {
      return NursesService.importNurses({
        formData: { file },
      })
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["nurses"] })
    },
    onError: (err: ApiError) => {
      handleError(err)
    },
  })
}
