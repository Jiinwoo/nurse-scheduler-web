import {createFileRoute, useNavigate} from '@tanstack/react-router'
import {
    Box,
    Button,
    Container,
    Flex,
    Heading,
    VStack,
    HStack,
    Text,
    Input,
    Textarea,
    Spinner,
} from '@chakra-ui/react'
import {Alert} from '@chakra-ui/react'
import {useForm} from 'react-hook-form'
import {FiCalendar, FiSettings, FiPlay, FiAlertCircle, FiInfo, FiHeart, FiClock} from 'react-icons/fi'
import {useGenerateSchedule} from '@/hooks/useSchedules'
import {useNurses} from '@/hooks/useNurses'
import {useShiftRequests} from '@/hooks/useShiftRequests'
import {usePreviousShifts} from '@/hooks/usePreviousShifts'
import {Field} from '@/components/ui/field'
import type {ScheduleGenerateRequest} from '@/client'

interface FormData {
    year: number
    month: number
    holidays: number
    holidays_over: number
    num_solutions: number
    reduced_acting_dates: string // 쉼표로 구분된 날짜들
}

export const Route = createFileRoute('/_layout/schedule-generator')({
    component: ScheduleGeneratorPage,
})

function ScheduleGeneratorPage() {
    const navigate = useNavigate()
    const generateMutation = useGenerateSchedule()

    // 다음 달 날짜 정보
    const today = new Date()
    const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1)
    const defaultYear = nextMonth.getFullYear()
    const defaultMonth = nextMonth.getMonth() + 1

    const {
        register,
        handleSubmit,
        watch,
        formState: {errors, isSubmitting},
    } = useForm<FormData>({
        defaultValues: {
            year: defaultYear,
            month: defaultMonth,
            holidays: 8,
            holidays_over: 0,
            num_solutions: 1,
            reduced_acting_dates: '',
        },
    })

    // 폼 값 감시
    const year = watch('year')
    const month = watch('month')

    // 제약 조건 검증 (임시 주석)
    // const {data: constraintValidation, isLoading: isValidating} = useValidateConstraints(year, month)
    // console.log("constraintValidation", constraintValidation)

    // 간호사 목록 조회
    const {data: nursesData} = useNurses({is_active: true})

    // 희망근무 요청 조회
    const {data: shiftRequestsData} = useShiftRequests({
        year,
        month,
    })

    // 이전달 근무 기록 조회 (이전 월)
    const prevMonth = month === 1 ? 12 : month - 1
    const prevYear = month === 1 ? year - 1 : year
    const {data: previousShiftsData} = usePreviousShifts({
        year: prevYear,
        month: prevMonth,
    })

    // 폼 제출 핸들러
    const onSubmit = async (data: FormData) => {
        try {
            // reduced_acting_dates 문자열을 숫자 배열로 변환
            const reducedActingDates = data.reduced_acting_dates
                ? data.reduced_acting_dates
                    .split(',')
                    .map(date => parseInt(date.trim()))
                    .filter(date => !isNaN(date))
                : []

            const requestData: ScheduleGenerateRequest = {
                year: data.year,
                month: data.month,
                holidays: data.holidays,
                holidays_over: data.holidays_over || undefined,
                num_solutions: data.num_solutions || undefined,
                reduced_acting_dates: reducedActingDates.length > 0 ? reducedActingDates : undefined,
            }

            await generateMutation.mutateAsync(requestData)

            // 성공 시 스케줄 목록으로 이동
            navigate({to: '/schedules'})
        } catch (error) {
            console.error('Schedule generation failed:', error)
        }
    }

    return (
        <Container maxW="4xl" py={8}>
            <VStack gap={6} align="stretch">
                {/* 헤더 */}
                <Flex alignItems="center" gap={3}>
                    <FiCalendar size={24}/>
                    <Heading size="lg">스케줄 생성</Heading>
                </Flex>

                {/* 설명 */}
                <Alert.Root status="info">
                    <FiInfo/>
                    <Alert.Description>
                        간호사 스케줄을 자동으로 생성합니다. 필요한 정보를 입력하고 '생성하기' 버튼을 클릭하세요.
                    </Alert.Description>
                </Alert.Root>

                {/* 제약 조건 검증 상태 (임시 주석) */}
                {/*
                {isValidating && (
                    <Alert.Root status="info">
                        <Spinner size="sm"/>
                        <Alert.Description>
                            제약 조건을 검증하고 있습니다...
                        </Alert.Description>
                    </Alert.Root>
                )}

                {constraintValidation && !(constraintValidation as any).is_valid && (
                    <Alert.Root status="error">
                        <FiAlertCircle/>
                        <VStack align="start" gap={1}>
                            <Alert.Title>제약 조건 오류</Alert.Title>
                            <Alert.Description>
                                다음 문제들을 해결해야 합니다:
                                <Box as="ul" mt={2} ml={4}>
                                    {(constraintValidation as any).errors?.map((error: string, index: number) => (
                                        <Box as="li" key={index}>{error}</Box>
                                    ))}
                                </Box>
                            </Alert.Description>
                        </VStack>
                    </Alert.Root>
                )}

                {constraintValidation && (constraintValidation as any).is_valid && (
                    <Alert.Root status="success">
                        <FiCheckCircle/>
                        <Alert.Description>
                            모든 제약 조건이 만족됩니다. 스케줄 생성이 가능합니다.
                        </Alert.Description>
                    </Alert.Root>
                )}
                */}

                {/* 메인 폼 */}
                <Box bg="white" p={6} borderRadius="md" boxShadow="sm">
                    <form onSubmit={handleSubmit(onSubmit)}>
                        <VStack gap={6}>
                            {/* 기본 정보 */}
                            <Box w="full">
                                <Heading size="md" mb={4}>
                                    <FiSettings style={{display: 'inline', marginRight: '8px'}}/>
                                    기본 설정
                                </Heading>

                                <VStack gap={4}>
                                    <HStack gap={4} w="full">
                                        <Field
                                            label="년도"
                                            invalid={!!errors.year}
                                            errorText={errors.year?.message}
                                            flex="1"
                                        >
                                            <Input
                                                type="number"
                                                {...register('year', {
                                                    required: '년도는 필수입니다.',
                                                    min: {value: 2020, message: '2020년 이후여야 합니다.'},
                                                    max: {value: 2030, message: '2030년 이전이어야 합니다.'},
                                                })}
                                            />
                                        </Field>

                                        <Field
                                            label="월"
                                            invalid={!!errors.month}
                                            errorText={errors.month?.message}
                                            flex="1"
                                        >
                                            <select
                                                {...register('month', {
                                                    required: '월은 필수입니다.',
                                                    min: {value: 1, message: '1-12월 사이여야 합니다.'},
                                                    max: {value: 12, message: '1-12월 사이여야 합니다.'},
                                                })}
                                                style={{
                                                    padding: '8px',
                                                    borderRadius: '4px',
                                                    border: '1px solid #ccc',
                                                    width: '100%'
                                                }}
                                            >
                                                {Array.from({length: 12}, (_, i) => i + 1).map(month => (
                                                    <option key={month} value={month}>{month}월</option>
                                                ))}
                                            </select>
                                        </Field>
                                    </HStack>

                                    <HStack gap={4} w="full">
                                        <Field
                                            label="기본 휴무일"
                                            invalid={!!errors.holidays}
                                            errorText={errors.holidays?.message}
                                            flex="1"
                                        >
                                            <Input
                                                type="number"
                                                {...register('holidays', {
                                                    required: '휴무일은 필수입니다.',
                                                    min: {value: 4, message: '최소 4일 이상이어야 합니다.'},
                                                    max: {value: 15, message: '최대 15일까지 가능합니다.'},
                                                })}
                                            />
                                        </Field>

                                        <Field
                                            label="추가 휴무일"
                                            invalid={!!errors.holidays_over}
                                            errorText={errors.holidays_over?.message}
                                            flex="1"
                                        >
                                            <Input
                                                type="number"
                                                {...register('holidays_over', {
                                                    min: {value: 0, message: '0 이상이어야 합니다.'},
                                                    max: {value: 5, message: '최대 5일까지 가능합니다.'},
                                                })}
                                            />
                                        </Field>
                                    </HStack>

                                    <Field
                                        label="생성할 솔루션 개수"
                                        invalid={!!errors.num_solutions}
                                        errorText={errors.num_solutions?.message}
                                        w="full"
                                    >
                                        <Input
                                            type="number"
                                            {...register('num_solutions', {
                                                min: {value: 1, message: '최소 1개 이상이어야 합니다.'},
                                                max: {value: 5, message: '최대 5개까지 가능합니다.'},
                                            })}
                                        />
                                    </Field>
                                </VStack>
                            </Box>

                            {/* 고급 옵션 */}
                            <Box w="full">
                                <Heading size="md" mb={4}>고급 옵션</Heading>

                                <Field
                                    label="주임간호사 감소 날짜"
                                    helperText="주임간호사 수를 줄일 날짜들을 쉼표로 구분해서 입력하세요 (예: 1, 15, 30)"
                                >
                                    <Textarea
                                        {...register('reduced_acting_dates')}
                                        placeholder="예: 1, 15, 30"
                                        rows={3}
                                    />
                                </Field>
                            </Box>

                            {/* 통계 정보 */}
                            {nursesData && (
                                <Box w="full" bg="gray.50" p={4} borderRadius="md">
                                    <Heading size="sm" mb={3}>현재 간호사 현황</Heading>
                                    <HStack gap={6}>
                                        <Text>
                                            <strong>전체:</strong> {nursesData.count}명
                                        </Text>
                                        <Text>
                                            <strong>야간
                                                가능:</strong> {nursesData.data.filter(n => n.night_possible).length}명
                                        </Text>
                                        <Text>
                                            <strong>시니어
                                                (5년+):</strong> {nursesData.data.filter(n => n.experience >= 5).length}명
                                        </Text>
                                    </HStack>
                                </Box>
                            )}

                            {/* 희망근무 요청 현황 */}
                            <Box w="full" bg="green.50" p={4} borderRadius="md">
                                <HStack gap={3} mb={3}>
                                    <FiHeart />
                                    <Heading size="sm">희망근무 요청 현황</Heading>
                                </HStack>
                                {shiftRequestsData ? (
                                    <HStack gap={6}>
                                        <Text>
                                            <strong>총 요청:</strong> {shiftRequestsData.count}건
                                        </Text>
                                        <Text>
                                            <strong>참여 간호사:</strong> {
                                                new Set(shiftRequestsData.data.map(r => r.nurse_id)).size
                                            }명
                                        </Text>
                                        <Text color="green.600">
                                            스케줄 생성 시 자동 반영
                                        </Text>
                                    </HStack>
                                ) : (
                                    <Text color="orange.600">
                                        희망근무 요청 데이터가 없습니다.
                                        <Text as="span" textDecoration="underline" cursor="pointer"
                                              onClick={() => window.open('/shift-requests', '_blank')}>
                                            희망근무 설정 페이지
                                        </Text>에서 추가하세요.
                                    </Text>
                                )}
                            </Box>

                            {/* 이전달 근무 기록 현황 */}
                            <Box w="full" bg="purple.50" p={4} borderRadius="md">
                                <HStack gap={3} mb={3}>
                                    <FiClock />
                                    <Heading size="sm">이전달 근무 기록 현황</Heading>
                                </HStack>
                                {previousShiftsData ? (
                                    <HStack gap={6}>
                                        <Text>
                                            <strong>총 기록:</strong> {previousShiftsData.count}건
                                        </Text>
                                        <Text>
                                            <strong>기간:</strong> {prevYear}년 {prevMonth}월
                                        </Text>
                                        <Text color="purple.600">
                                            연속성 제약조건에 활용
                                        </Text>
                                    </HStack>
                                ) : (
                                    <Text color="orange.600">
                                        이전달 근무 기록이 없습니다.
                                        <Text as="span" textDecoration="underline" cursor="pointer"
                                              onClick={() => window.open('/previous-shifts', '_blank')}>
                                            이전달 근무 설정 페이지
                                        </Text>에서 추가하세요.
                                    </Text>
                                )}
                            </Box>

                            {/* 제출 버튼 */}
                            <Button
                                type="submit"
                                colorScheme="blue"
                                size="lg"
                                w="full"
                                disabled={
                                    isSubmitting ||
                                    generateMutation.isPending
                                    // || Boolean(constraintValidation && !(constraintValidation as any)?.is_valid)
                                }
                            >
                                {isSubmitting || generateMutation.isPending ? (
                                    <>
                                        <Spinner size="sm" mr={2}/>
                                        스케줄 생성 중...
                                    </>
                                ) : (
                                    <>
                                        <FiPlay style={{marginRight: '8px'}}/>
                                        스케줄 생성하기
                                    </>
                                )}
                            </Button>

                            {/* 에러 메시지 */}
                            {generateMutation.error && (
                                <Alert.Root status="error">
                                    <FiAlertCircle/>
                                    <Alert.Description>
                                        {generateMutation.error.message || '스케줄 생성 중 오류가 발생했습니다.'}
                                    </Alert.Description>
                                </Alert.Root>
                            )}
                        </VStack>
                    </form>
                </Box>

                {/* 도움말 */}
                <Box bg="blue.50" p={4} borderRadius="md">
                    <Heading size="sm" mb={2}>도움말</Heading>
                    <VStack align="start" gap={1} fontSize="sm">
                        <Text>• 기본 휴무일: 모든 간호사가 받을 기본 휴무일 수입니다.</Text>
                        <Text>• 추가 휴무일: 일부 간호사가 추가로 받을 휴무일 수입니다.</Text>
                        <Text>• 솔루션 개수: 여러 대안 스케줄을 생성하여 최적안을 선택할 수 있습니다.</Text>
                        <Text>• 시니어 간호사: 야간 근무 시 반드시 1명 이상이 필요합니다.</Text>
                    </VStack>
                </Box>
            </VStack>
        </Container>
    )
}
