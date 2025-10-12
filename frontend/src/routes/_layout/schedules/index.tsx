import {
    Alert,
    Badge,
    Box,
    Button,
    Container,
    Flex,
    Heading,
    HStack,
    Spinner,
    Table,
    Text,
    VStack,
} from "@chakra-ui/react"
import {createFileRoute, Link} from "@tanstack/react-router"
import {useState} from "react"
import {
    FiAlertCircle,
    FiCalendar,
    FiEye,
    FiInfo,
    FiPlus,
    FiTrash2,
} from "react-icons/fi"
import type {ScheduleStatus} from "@/client"
import {Field} from "@/components/ui/field"
import {useDeleteSchedule, useSchedules} from "@/hooks/useSchedules"

// 상태 한국어 매핑
const statusLabels: Record<ScheduleStatus, string> = {
    draft: "초안",
    approved: "승인됨",
    published: "게시됨",
}

// 상태 색상 매핑
const statusColors: Record<ScheduleStatus, string> = {
    draft: "yellow",
    approved: "blue",
    published: "green",
}
export const Route = createFileRoute("/_layout/schedules/")({
    component: SchedulesPage,
})

function SchedulesPage() {
    // 다음 달 기준으로 필터 설정
    const today = new Date()
    const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1)
    const defaultYear = nextMonth.getFullYear()
    const defaultMonth = nextMonth.getMonth() + 1

    // 필터 상태
    const [filters, setFilters] = useState({
        year: defaultYear,
        month: defaultMonth,
        status: "" as ScheduleStatus | "",
        skip: 0,
        limit: 100,
    })

    // API 호출
    const {
        data: schedulesData,
        isLoading,
        error,
    } = useSchedules({
        ...filters,
        status: filters.status || undefined,
    })
    const deleteScheduleMutation = useDeleteSchedule()

    // 필터 변경 핸들러
    const handleFilterChange = (key: string, value: any) => {
        setFilters((prev) => ({...prev, [key]: value, skip: 0}))
    }

    // 상태 변경 핸들러 (현재 사용하지 않음)
    // const handleStatusChange = async (scheduleId: string, newStatus: ScheduleStatus) => {
    //   try {
    //     await updateStatusMutation.mutateAsync({
    //       scheduleId,
    //       data: { status: newStatus },
    //     })
    //     console.log('상태 변경 완료:', statusLabels[newStatus])
    //   } catch (error) {
    //     console.error('Status update failed:', error)
    //   }
    // }

    // 삭제 핸들러
    const handleDelete = async (
        scheduleId: string,
        year: number,
        month: number,
    ) => {
        if (
            window.confirm(`${year}년 ${month}월 스케줄을 정말 삭제하시겠습니까?`)
        ) {
            try {
                await deleteScheduleMutation.mutateAsync(scheduleId)
                console.log("스케줄 삭제 완료:", year, month)
            } catch (error) {
                console.error("Delete failed:", error)
            }
        }
    }

    // 현재 날짜 정보
    const currentYear = new Date().getFullYear()
    const currentMonth = new Date().getMonth() + 1

    if (error) {
        return (
            <Container maxW="7xl" py={8}>
                <Alert.Root status="error">
                    <FiAlertCircle/>
                    <Alert.Description>
                        스케줄 목록을 불러오는 중 오류가 발생했습니다.
                    </Alert.Description>
                </Alert.Root>
            </Container>
        )
    }

    return (
        <Container maxW="7xl" py={8}>
            <VStack gap={6} align="stretch">
                {/* 헤더 */}
                <Flex justifyContent="space-between" alignItems="center">
                    <HStack gap={3}>
                        <FiCalendar size={24}/>
                        <Heading size="lg">스케줄 관리</Heading>
                    </HStack>
                    <HStack gap={2}>
                        <Button colorScheme="blue" asChild>
                            <Link to="/schedule-generator">
                                <FiPlus/>새 스케줄 생성
                            </Link>
                        </Button>
                    </HStack>
                </Flex>

                {/* 필터 */}
                <Box bg="white" p={4} borderRadius="md" boxShadow="sm">
                    <HStack gap={4} wrap="wrap">
                        <Field label="연도" w="150px">
                            <select
                                value={filters.year}
                                onChange={(e) =>
                                    handleFilterChange("year", parseInt(e.target.value, 10))
                                }
                                style={{
                                    padding: "8px",
                                    borderRadius: "4px",
                                    border: "1px solid #ccc",
                                    width: "100%",
                                }}
                            >
                                {Array.from({length: 5}, (_, i) => currentYear - 2 + i).map(
                                    (year) => (
                                        <option key={year} value={year}>
                                            {year}년
                                        </option>
                                    ),
                                )}
                            </select>
                        </Field>

                        <Field label="월" w="120px">
                            <select
                                value={filters.month}
                                onChange={(e) =>
                                    handleFilterChange("month", parseInt(e.target.value, 10))
                                }
                                style={{
                                    padding: "8px",
                                    borderRadius: "4px",
                                    border: "1px solid #ccc",
                                    width: "100%",
                                }}
                            >
                                {Array.from({length: 12}, (_, i) => i + 1).map((month) => (
                                    <option key={month} value={month}>
                                        {month}월
                                    </option>
                                ))}
                            </select>
                        </Field>

                        <Field label="상태" w="150px">
                            <select
                                value={filters.status}
                                onChange={(e) =>
                                    handleFilterChange("status", e.target.value as ScheduleStatus)
                                }
                                style={{
                                    padding: "8px",
                                    borderRadius: "4px",
                                    border: "1px solid #ccc",
                                    width: "100%",
                                }}
                            >
                                <option value="">전체</option>
                                <option value="draft">초안</option>
                                <option value="approved">승인됨</option>
                                <option value="published">게시됨</option>
                            </select>
                        </Field>
                    </HStack>
                </Box>

                {/* 스케줄 목록 */}
                <Box bg="white" borderRadius="md" overflow="hidden" boxShadow="sm">
                    {isLoading ? (
                        <Flex justify="center" p={8}>
                            <Spinner size="lg"/>
                        </Flex>
                    ) : (
                        <Table.Root>
                            <Table.Header bg="gray.50">
                                <Table.Row>
                                    <Table.ColumnHeader>기간</Table.ColumnHeader>
                                    <Table.ColumnHeader>휴무일</Table.ColumnHeader>
                                    <Table.ColumnHeader>상태</Table.ColumnHeader>
                                    <Table.ColumnHeader>생성일</Table.ColumnHeader>
                                    <Table.ColumnHeader>액션</Table.ColumnHeader>
                                </Table.Row>
                            </Table.Header>
                            <Table.Body>
                                {!schedulesData?.data?.length ? (
                                    <Table.Row>
                                        <Table.Cell colSpan={5}>
                                            <VStack py={8} gap={4}>
                                                <Text color="gray.500">
                                                    조건에 맞는 스케줄이 없습니다.
                                                </Text>
                                                <Button colorScheme="blue" variant="outline" asChild>
                                                    <Link to="/schedule-generator">
                                                        <FiPlus/>첫 스케줄 생성하기
                                                    </Link>
                                                </Button>
                                            </VStack>
                                        </Table.Cell>
                                    </Table.Row>
                                ) : (
                                    schedulesData.data.map((schedule) => (
                                        <Table.Row key={schedule.id}>
                                            <Table.Cell>
                                                <VStack align="start" gap={0}>
                                                    <Text fontWeight="medium">
                                                        {schedule.year}년 {schedule.month}월
                                                    </Text>
                                                    {schedule.year === currentYear &&
                                                        schedule.month === currentMonth && (
                                                            <Badge colorScheme="blue" size="sm">
                                                                이번 달
                                                            </Badge>
                                                        )}
                                                </VStack>
                                            </Table.Cell>
                                            <Table.Cell>
                                                <VStack align="start" gap={0}>
                                                    <Text>기본: {schedule.holidays}일</Text>
                                                    {schedule.holidays_over &&
                                                        schedule.holidays_over > 0 && (
                                                            <Text fontSize="sm" color="gray.600">
                                                                추가: +{schedule.holidays_over}일
                                                            </Text>
                                                        )}
                                                </VStack>
                                            </Table.Cell>
                                            <Table.Cell>
                                                <Box>
                                                    <Badge
                                                        colorScheme={
                                                            statusColors[schedule.status || "draft"]
                                                        }
                                                    >
                                                        {statusLabels[schedule.status || "draft"]}
                                                    </Badge>
                                                </Box>
                                            </Table.Cell>
                                            <Table.Cell>
                                                <Text fontSize="sm">
                                                    {new Date(schedule.created_at).toLocaleDateString(
                                                        "ko-KR",
                                                    )}
                                                </Text>
                                            </Table.Cell>
                                            <Table.Cell>
                                                <HStack gap={1}>
                                                    <Button size="sm" variant="ghost" asChild>
                                                        <Link
                                                            to="/schedules/$scheduleId"
                                                            params={{scheduleId: schedule.id}}
                                                        >
                                                            <FiEye/>
                                                        </Link>
                                                    </Button>
                                                    <Button
                                                        size="sm"
                                                        variant="ghost"
                                                        color="red.500"
                                                        onClick={() =>
                                                            handleDelete(
                                                                schedule.id,
                                                                schedule.year,
                                                                schedule.month,
                                                            )
                                                        }
                                                        disabled={
                                                            deleteScheduleMutation.isPending ||
                                                            schedule.status === "published"
                                                        }
                                                    >
                                                        <FiTrash2/>
                                                    </Button>
                                                </HStack>
                                            </Table.Cell>
                                        </Table.Row>
                                    ))
                                )}
                            </Table.Body>
                        </Table.Root>
                    )}
                </Box>

                {/* 통계 정보 */}
                {schedulesData && schedulesData.data.length > 0 && (
                    <Box bg="white" p={4} borderRadius="md" boxShadow="sm">
                        <HStack gap={6}>
                            <VStack>
                                <Text fontSize="2xl" fontWeight="bold">
                                    {schedulesData.count}
                                </Text>
                                <Text fontSize="sm" color="gray.600">
                                    총 스케줄
                                </Text>
                            </VStack>
                            <VStack>
                                <Text fontSize="2xl" fontWeight="bold" color="yellow.500">
                                    {
                                        schedulesData.data.filter((s) => s.status === "draft")
                                            .length
                                    }
                                </Text>
                                <Text fontSize="sm" color="gray.600">
                                    초안
                                </Text>
                            </VStack>
                            <VStack>
                                <Text fontSize="2xl" fontWeight="bold" color="blue.500">
                                    {
                                        schedulesData.data.filter((s) => s.status === "approved")
                                            .length
                                    }
                                </Text>
                                <Text fontSize="sm" color="gray.600">
                                    승인됨
                                </Text>
                            </VStack>
                            <VStack>
                                <Text fontSize="2xl" fontWeight="bold" color="green.500">
                                    {
                                        schedulesData.data.filter((s) => s.status === "published")
                                            .length
                                    }
                                </Text>
                                <Text fontSize="sm" color="gray.600">
                                    게시됨
                                </Text>
                            </VStack>
                        </HStack>
                    </Box>
                )}

                {/* 도움말 */}
                <Alert.Root status="info">
                    <FiInfo/>
                    <VStack align="start" gap={1}>
                        <Alert.Title>스케줄 상태 안내</Alert.Title>
                        <Alert.Description>
                            • 초안: 생성된 상태, 수정 가능 • 승인됨: 검토 완료, 게시 준비 •
                            게시됨: 공개된 상태, 삭제 불가
                        </Alert.Description>
                    </VStack>
                </Alert.Root>
            </VStack>
        </Container>
    )
}
