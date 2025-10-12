import {
  Alert,
  Button,
  DialogActionTrigger,
  DialogBody,
  DialogCloseTrigger,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogRoot,
  DialogTitle,
  Input,
  NumberInput,
  Switch,
  VStack,
} from "@chakra-ui/react"
import { useEffect } from "react"
import { Controller, useForm } from "react-hook-form"
import { FiAlertCircle } from "react-icons/fi"
import type { NurseCreate, NursePublic, NurseUpdate, RoleType } from "@/client"
import { Field } from "@/components/ui/field"
import { useCreateNurse, useUpdateNurse } from "@/hooks/useNurses"

interface NurseFormModalProps {
  isOpen: boolean
  onClose: () => void
  nurse?: NursePublic // 수정 모드일 때만 전달
}

interface FormData {
  name: string
  experience: number
  team: string
  night_possible: boolean
  role: RoleType
  is_active: boolean
}

export function NurseFormModal({
  isOpen,
  onClose,
  nurse,
}: NurseFormModalProps) {
  const isEditMode = !!nurse
  const createNurseMutation = useCreateNurse()
  const updateNurseMutation = useUpdateNurse()

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    defaultValues: {
      name: "",
      experience: 0,
      team: "",
      night_possible: true,
      role: "acting",
      is_active: true,
    },
  })

  // 폼 리셋 (모달 열릴 때)
  useEffect(() => {
    if (isOpen) {
      if (nurse) {
        // 수정 모드: 기존 데이터로 초기화
        reset({
          name: nurse.name,
          experience: nurse.experience,
          team: nurse.team,
          night_possible: nurse.night_possible,
          role: nurse.role,
          is_active: nurse.is_active,
        })
      } else {
        // 등록 모드: 기본값으로 초기화
        reset({
          name: "",
          experience: 0,
          team: "",
          night_possible: true,
          role: "acting",
          is_active: true,
        })
      }
    }
  }, [isOpen, nurse, reset])

  // 폼 제출 핸들러
  const onSubmit = async (data: FormData) => {
    try {
      if (isEditMode && nurse) {
        const updateData: NurseUpdate = {
          name: data.name,
          experience: data.experience,
          team: data.team,
          night_possible: data.night_possible,
          role: data.role,
          is_active: data.is_active,
        }
        await updateNurseMutation.mutateAsync({
          nurseId: nurse.id,
          data: updateData,
        })
      } else {
        const createData: NurseCreate = {
          name: data.name,
          experience: data.experience,
          team: data.team,
          night_possible: data.night_possible,
          role: data.role,
          is_active: data.is_active,
        }
        await createNurseMutation.mutateAsync(createData)
      }
      onClose()
    } catch (error) {
      console.error("Form submission failed:", error)
    }
  }

  // 모달 닫기 핸들러
  const handleClose = () => {
    reset()
    onClose()
  }

  const mutation = isEditMode ? updateNurseMutation : createNurseMutation

  return (
    <DialogRoot
      open={isOpen}
      onOpenChange={(e) => (e.open ? undefined : handleClose())}
      size="md"
    >
      <DialogContent>
        <form onSubmit={handleSubmit(onSubmit)}>
          <DialogHeader>
            <DialogTitle>
              {isEditMode ? "간호사 정보 수정" : "새 간호사 등록"}
            </DialogTitle>
            <DialogCloseTrigger />
          </DialogHeader>

          <DialogBody>
            <VStack gap={4}>
              {/* 에러 메시지 */}
              {mutation.error && (
                <Alert.Root status="error">
                  <FiAlertCircle />
                  <Alert.Description>
                    {mutation.error.message || "처리 중 오류가 발생했습니다."}
                  </Alert.Description>
                </Alert.Root>
              )}

              {/* 이름 */}
              <Field
                label="이름"
                invalid={!!errors.name}
                errorText={errors.name?.message}
              >
                <Input
                  {...register("name", {
                    required: "이름은 필수입니다.",
                    minLength: {
                      value: 2,
                      message: "이름은 최소 2글자입니다.",
                    },
                  })}
                  placeholder="간호사 이름을 입력하세요"
                />
              </Field>

              {/* 경력 */}
              <Field
                label="경력 (년)"
                invalid={!!errors.experience}
                errorText={errors.experience?.message}
              >
                <Controller
                  name="experience"
                  control={control}
                  rules={{
                    required: "경력은 필수입니다.",
                    min: { value: 0, message: "경력은 0년 이상이어야 합니다." },
                  }}
                  render={({ field }) => (
                    <NumberInput.Root
                      value={field.value.toString()}
                      onValueChange={(details) =>
                        field.onChange(parseInt(details.value, 10) || 0)
                      }
                      min={0}
                      max={50}
                    >
                      <NumberInput.Input placeholder="경력을 입력하세요" />
                      <NumberInput.Control />
                    </NumberInput.Root>
                  )}
                />
              </Field>

              {/* 팀 */}
              <Field
                label="팀"
                invalid={!!errors.team}
                errorText={errors.team?.message}
              >
                <Input
                  {...register("team", {
                    required: "팀은 필수입니다.",
                  })}
                  placeholder="소속 팀을 입력하세요"
                />
              </Field>

              {/* 역할 */}
              <Field label="역할">
                <Controller
                  name="role"
                  control={control}
                  render={({ field }) => (
                    <select {...field}>
                      <option value="acting">주임간호사</option>
                      <option value="charge">수간호사</option>
                      <option value="training_charge">교육전담간호사</option>
                    </select>
                  )}
                />
              </Field>

              {/* 야간근무 가능 여부 */}
              <Field label="야간근무 가능">
                <Controller
                  name="night_possible"
                  control={control}
                  render={({ field: { value, onChange } }) => (
                    <Switch.Root
                      checked={value}
                      onCheckedChange={(details) => onChange(details.checked)}
                    >
                      <Switch.HiddenInput />
                      <Switch.Control />
                    </Switch.Root>
                  )}
                />
              </Field>

              {/* 활성 상태 */}
              <Field label="활성 상태">
                <Controller
                  name="is_active"
                  control={control}
                  render={({ field: { value, onChange } }) => (
                    <Switch.Root
                      checked={value}
                      onCheckedChange={(details) => onChange(details.checked)}
                    >
                      <Switch.HiddenInput />
                      <Switch.Control />
                    </Switch.Root>
                  )}
                />
              </Field>
            </VStack>
          </DialogBody>

          <DialogFooter>
            <DialogActionTrigger asChild>
              <Button variant="outline" onClick={handleClose}>
                취소
              </Button>
            </DialogActionTrigger>
            <Button
              type="submit"
              colorScheme="blue"
              loading={isSubmitting || mutation.isPending}
              loadingText={isEditMode ? "수정 중..." : "등록 중..."}
            >
              {isEditMode ? "수정" : "등록"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </DialogRoot>
  )
}
