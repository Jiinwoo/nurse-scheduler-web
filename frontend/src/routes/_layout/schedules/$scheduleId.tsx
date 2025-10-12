import {useState} from 'react'
import {createFileRoute, useNavigate} from '@tanstack/react-router'
import {
    Box,
    Button,
    Container,
    Flex,
    Heading,
    Table,
    Badge,
    VStack,
    HStack,
    Text,
    Spinner,
    Grid,
    GridItem,
    SimpleGrid,
} from '@chakra-ui/react'
import {Alert} from '@chakra-ui/react'
import {
    FiArrowLeft,
    FiCalendar,
    FiAlertCircle,
    FiInfo,
    FiCheck,
    FiUpload,
    FiGrid,
    FiDownload,
    FiEdit,
} from 'react-icons/fi'
import {useSchedule, useUpdateScheduleStatus, useBulkUpdateAssignments} from '@/hooks/useSchedules'
import {useNurses} from '@/hooks/useNurses'
import {useReadLastDaysShifts} from '@/hooks/usePreviousShifts'
import {useShiftRequests} from '@/hooks/useShiftRequests'
import type {ScheduleStatus, ShiftType} from '@/client'
import {exportScheduleToExcel} from '@/utils/exportScheduleToExcel'
import {ScheduleEditor} from '@/components/Schedules/ScheduleEditor'

const statusLabels: Record<ScheduleStatus, string> = {
    draft: '초안',
    approved: '승인됨',
    published: '게시됨',
}

const statusColors: Record<ScheduleStatus, string> = {
    draft: 'yellow',
    approved: 'blue',
    published: 'green',
}

const shiftLabels: Record<ShiftType, string> = {
    D: 'D',
    E: 'E',
    N: 'N',
    O: 'O',
}

const shiftColors: Record<ShiftType, string> = {
    D: 'blue',
    E: 'orange',
    N: 'purple',
    O: 'gray',
}

export const Route = createFileRoute('/_layout/schedules/$scheduleId')({
    component: ScheduleDetailPage,
})

function ScheduleDetailPage() {
    const navigate = useNavigate()
    const {scheduleId} = Route.useParams()

    const {data: schedule, isLoading, error} = useSchedule(scheduleId)
    const {data: nursesData} = useNurses()
    const updateStatusMutation = useUpdateScheduleStatus()
    const bulkUpdateMutation = useBulkUpdateAssignments()

    // 이전달 마지막 5일 근무 데이터 조회
    const {data: lastDaysShifts} = useReadLastDaysShifts({
        year: schedule?.year || 0,
        month: schedule?.month || 0,
        days: 5
    })

    // 희망 근무 요청 데이터 조회
    const {data: shiftRequests} = useShiftRequests({
        year: schedule?.year || 0,
        month: schedule?.month || 0
    })

    const [selectedDate, setSelectedDate] = useState<string | null>(null)
    const [viewType, setViewType] = useState<'table' | 'calendar'>('table')
    const [editMode, setEditMode] = useState(false)

    const handleStatusChange = async (newStatus: ScheduleStatus) => {
        if (window.confirm(`스케줄 상태를 "${statusLabels[newStatus]}"로 변경하시겠습니까?`)) {
            try {
                await updateStatusMutation.mutateAsync({
                    scheduleId,
                    data: {status: newStatus},
                })
            } catch (error) {
                console.error('Status update failed:', error)
            }
        }
    }

    const handleExcelExport = () => {
        if (!schedule || !nursesData?.data) return

        exportScheduleToExcel({
            schedule,
            nurses: nursesData.data,
            lastDaysShifts: lastDaysShifts?.data || []
        })
    }

    if (isLoading) {
        return (
            <Container maxW="7xl" py={8}>
                <Flex justify="center" align="center" minH="400px">
                    <Spinner size="xl"/>
                </Flex>
            </Container>
        )
    }

    if (error || !schedule) {
        return (
            <Container maxW="7xl" py={8}>
                <Alert.Root status="error">
                    <FiAlertCircle/>
                    <Alert.Description>
                        스케줄을 불러오는 중 오류가 발생했습니다.
                    </Alert.Description>
                </Alert.Root>
            </Container>
        )
    }

    // 날짜별 배정 정보 구성
    const year = schedule.year
    const month = schedule.month
    const daysInMonth = new Date(year, month, 0).getDate()
    const firstDayOfWeek = new Date(year, month - 1, 1).getDay()

    const assignmentsByDate: Record<string, any[]> = {}
    schedule.assignments.forEach(assignment => {
        const date = new Date(assignment.assignment_date).getDate().toString()
        if (!assignmentsByDate[date]) {
            assignmentsByDate[date] = []
        }
        assignmentsByDate[date].push(assignment)
    })

    // 간호사별 통계
    const nurseStats: Record<string, Record<ShiftType, number>> = {}
    schedule.assignments.forEach(assignment => {
        const nurseId = assignment.nurse_id
        if (!nurseStats[nurseId]) {
            nurseStats[nurseId] = {D: 0, E: 0, N: 0, O: 0}
        }
        nurseStats[nurseId][assignment.shift_type]++
    })

    // 간호사별 날짜별 근무 배정
    const nurseAssignments: Record<string, Record<string, ShiftType>> = {}
    schedule.assignments.forEach(assignment => {
        const nurseId = assignment.nurse_id
        const date = new Date(assignment.assignment_date).getDate().toString()
        if (!nurseAssignments[nurseId]) {
            nurseAssignments[nurseId] = {}
        }
        nurseAssignments[nurseId][date] = assignment.shift_type
    })

    // 간호사를 경력순으로 정렬
    const sortedNurses = nursesData?.data
        ? [...nursesData.data].sort((a, b) => {
            // 경력 내림차순, 같으면 이름순
            if (b.experience !== a.experience) {
                return b.experience - a.experience
            }
            return a.name.localeCompare(b.name)
        })
        : []

    // 이전달 마지막 5일 근무 데이터 처리
    const lastDaysAssignments: Record<string, Record<string, ShiftType>> = {}
    lastDaysShifts?.data.forEach(shift => {
        const nurseId = shift.nurse_id
        const shiftDate = new Date(shift.shift_date)
        const day = shiftDate.getDate().toString()
        if (!lastDaysAssignments[nurseId]) {
            lastDaysAssignments[nurseId] = {}
        }
        lastDaysAssignments[nurseId][day] = shift.shift_type
    })

    // 이전달 마지막 5일 날짜 계산
    const prevMonthLastDays: number[] = []
    if (schedule) {
        const prevMonth = schedule.month === 1 ? 12 : schedule.month - 1
        const prevYear = schedule.month === 1 ? schedule.year - 1 : schedule.year
        const daysInPrevMonth = new Date(prevYear, prevMonth, 0).getDate()
        for (let i = 4; i >= 0; i--) {
            prevMonthLastDays.push(daysInPrevMonth - i)
        }
    }

    // 희망 근무 요청을 날짜별로 그룹화
    const shiftRequestsByDate: Record<string, Array<{ nurseName: string, nurseId: string, shiftType: ShiftType }>> = {}
    shiftRequests?.data.forEach(request => {
        const date = new Date(request.request_date).getDate().toString()
        if (!shiftRequestsByDate[date]) {
            shiftRequestsByDate[date] = []
        }
        const nurse = nursesData?.data.find(n => n.id === request.nurse_id)
        if (nurse) {
            shiftRequestsByDate[date].push({
                nurseName: nurse.name,
                nurseId: nurse.id,
                shiftType: request.shift_type
            })
        }
    })

    // 다음 상태 결정
    const getNextStatus = (currentStatus: ScheduleStatus): ScheduleStatus | null => {
        switch (currentStatus) {
            case 'draft':
                return 'approved'
            case 'approved':
                return 'published'
            default:
                return null
        }
    }

    const nextStatus = getNextStatus(schedule.status || 'draft')

    // 테이블 뷰 렌더링 함수
    const renderTableView = () => (
        <Box bg="white" borderRadius="md" overflow="hidden" boxShadow="sm">
            <Heading size="md" p={4} bg="gray.50">간호사별 월간 근무표</Heading>
            <Box overflowX="auto">
                <Table.Root>
                    <Table.Header>
                        <Table.Row>
                            <Table.ColumnHeader position="sticky" left={0} bg="white" zIndex={1} minW="150px">
                                간호사
                            </Table.ColumnHeader>

                            {/* 이전달 마지막 5일 헤더 */}
                            {prevMonthLastDays.map((date) => {
                                const prevMonth = schedule.month === 1 ? 12 : schedule.month - 1
                                const prevYear = schedule.month === 1 ? schedule.year - 1 : schedule.year
                                const dayOfWeek = new Date(prevYear, prevMonth - 1, date).getDay()
                                const isWeekend = dayOfWeek === 0 || dayOfWeek === 6
                                return (
                                    <Table.ColumnHeader
                                        key={`prev-${date}`}
                                        textAlign="center"
                                        minW="45px"
                                        bg={isWeekend ? "red.100" : "gray.100"}
                                        opacity={0.7}
                                        borderStyle="dashed"
                                    >
                                        <VStack gap={0}>
                                            <Text fontSize="xs" color="gray.500">
                                                {['일', '월', '화', '수', '목', '금', '토'][dayOfWeek]}
                                            </Text>
                                            <Text fontSize="sm" fontWeight="bold" color="gray.600">{date}</Text>
                                            <Text fontSize="xs" color="gray.400">이전</Text>
                                        </VStack>
                                    </Table.ColumnHeader>
                                )
                            })}

                            {/* 현재달 헤더 */}
                            {Array.from({length: daysInMonth}, (_, i) => {
                                const date = i + 1
                                const dayOfWeek = new Date(year, month - 1, date).getDay()
                                const isWeekend = dayOfWeek === 0 || dayOfWeek === 6
                                return (
                                    <Table.ColumnHeader
                                        key={date}
                                        textAlign="center"
                                        minW="45px"
                                        bg={isWeekend ? "red.50" : "white"}
                                    >
                                        <VStack gap={0}>
                                            <Text fontSize="xs" color="gray.600">
                                                {['일', '월', '화', '수', '목', '금', '토'][dayOfWeek]}
                                            </Text>
                                            <Text fontSize="sm" fontWeight="bold">{date}</Text>
                                        </VStack>
                                    </Table.ColumnHeader>
                                )
                            })}
                        </Table.Row>
                    </Table.Header>
                    <Table.Body>
                        {sortedNurses.map((nurse) => (
                            <Table.Row key={nurse.id}>
                                <Table.Cell position="sticky" left={0} bg="white" zIndex={1} borderRight="1px solid"
                                            borderColor="gray.200">
                                    <VStack align="start" gap={0} py={2}>
                                        <Text fontWeight="medium" fontSize="sm">{nurse.name}</Text>
                                        <Text fontSize="xs" color="gray.600">
                                            {nurse.experience}년차 • {nurse.team}
                                        </Text>
                                    </VStack>
                                </Table.Cell>

                                {/* 이전달 마지막 5일 셀 */}
                                {prevMonthLastDays.map((date) => {
                                    const prevMonth = schedule.month === 1 ? 12 : schedule.month - 1
                                    const prevYear = schedule.month === 1 ? schedule.year - 1 : schedule.year
                                    const dayOfWeek = new Date(prevYear, prevMonth - 1, date).getDay()
                                    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6
                                    const shiftType = lastDaysAssignments[nurse.id]?.[date.toString()]

                                    return (
                                        <Table.Cell
                                            key={`prev-${date}`}
                                            textAlign="center"
                                            bg={isWeekend ? "red.100" : "gray.50"}
                                            opacity={0.8}
                                            py={3}
                                            borderStyle="dashed"
                                        >
                                            {shiftType ? (
                                                <Badge
                                                    colorScheme={shiftColors[shiftType]}
                                                    fontSize="xs"
                                                    px={1}
                                                    py={1}
                                                    opacity={0.8}
                                                    variant="outline"
                                                >
                                                    {shiftLabels[shiftType]}
                                                </Badge>
                                            ) : (
                                                <Text fontSize="xs" color="gray.400">-</Text>
                                            )}
                                        </Table.Cell>
                                    )
                                })}

                                {/* 현재달 셀 */}
                                {Array.from({length: daysInMonth}, (_, i) => {
                                    const date = (i + 1).toString()
                                    const dayOfWeek = new Date(year, month - 1, i + 1).getDay()
                                    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6
                                    const shiftType = nurseAssignments[nurse.id]?.[date]
                                    const shiftRequest = shiftRequestsByDate[date]?.find(req => req.nurseId === nurse.id)

                                    return (
                                        <Table.Cell
                                            key={date}
                                            textAlign="center"
                                            bg={isWeekend ? "red.50" : "white"}
                                            py={3}
                                            position="relative"
                                        >
                                            {shiftType ? (
                                                <Badge
                                                    colorScheme={shiftColors[shiftType]}
                                                    fontSize="xs"
                                                    px={2}
                                                    py={1}
                                                    fontWeight="bold"
                                                    bg={
                                                        shiftType === 'D' ? 'blue.100' :
                                                            shiftType === 'E' ? 'orange.100' :
                                                                shiftType === 'N' ? 'purple.100' :
                                                                    'gray.100'
                                                    }
                                                    color={
                                                        shiftType === 'D' ? 'blue.800' :
                                                            shiftType === 'E' ? 'orange.800' :
                                                                shiftType === 'N' ? 'purple.800' :
                                                                    'gray.600'
                                                    }
                                                    borderWidth="1px"
                                                    borderColor={
                                                        shiftType === 'D' ? 'blue.300' :
                                                            shiftType === 'E' ? 'orange.300' :
                                                                shiftType === 'N' ? 'purple.300' :
                                                                    'gray.300'
                                                    }
                                                >
                                                    {shiftLabels[shiftType]}
                                                </Badge>
                                            ) : shiftRequest ? (
                                                <Badge
                                                    colorScheme="yellow"
                                                    fontSize="xs"
                                                    px={2}
                                                    py={1}
                                                    variant="outline"
                                                >
                                                    {shiftLabels[shiftRequest.shiftType]}
                                                </Badge>
                                            ) : (
                                                <Text fontSize="xs" color="gray.300">-</Text>
                                            )}
                                            {shiftRequest && (
                                                <Text
                                                    position="absolute"
                                                    top="2px"
                                                    right="2px"
                                                    fontSize="9px"
                                                    fontWeight="bold"
                                                    color="orange.600"
                                                    bg="orange.100"
                                                    px={1}
                                                    borderRadius="2px"
                                                    lineHeight="1"
                                                >
                                                    {shiftLabels[shiftRequest.shiftType]}
                                                </Text>
                                            )}
                                        </Table.Cell>
                                    )
                                })}
                            </Table.Row>
                        ))}
                    </Table.Body>
                </Table.Root>
            </Box>
        </Box>
    )

    return (
        <Container maxW="7xl" py={8}>
            <VStack gap={6} align="stretch">
                {/* 헤더 */}
                <Flex justifyContent="space-between" alignItems="center">
                    <HStack gap={3}>
                        <Button variant="ghost" onClick={() => navigate({to: '/schedules'})}>
                            <FiArrowLeft/>
                        </Button>
                        <FiCalendar size={24}/>
                        <Heading size="lg">
                            {schedule.year}년 {schedule.month}월 스케줄
                        </Heading>
                        <Badge colorScheme={statusColors[schedule.status || 'draft']}>
                            {statusLabels[schedule.status || 'draft']}
                        </Badge>
                    </HStack>
                    <HStack gap={2}>
                        <Button
                            variant={viewType === 'table' ? 'solid' : 'outline'}
                            colorScheme={viewType === 'table' ? 'blue' : 'gray'}
                            onClick={() => {
                                setViewType('table')
                                setEditMode(false)
                            }}
                            size="sm"
                        >
                            <FiGrid/>
                            테이블
                        </Button>
                        <Button
                            variant={viewType === 'calendar' ? 'solid' : 'outline'}
                            colorScheme={viewType === 'calendar' ? 'blue' : 'gray'}
                            onClick={() => {
                                setViewType('calendar')
                                setEditMode(false)
                            }}
                            size="sm"
                        >
                            <FiCalendar/>
                            캘린더
                        </Button>
                        {schedule.status === 'draft' && (
                            <Button
                                variant={editMode ? 'solid' : 'outline'}
                                colorScheme={editMode ? 'orange' : 'gray'}
                                onClick={() => setEditMode(!editMode)}
                                size="sm"
                            >
                                <FiEdit/>
                                {editMode ? '편집 모드 종료' : '편집 모드'}
                            </Button>
                        )}
                        <Button
                            colorScheme="green"
                            onClick={handleExcelExport}
                            size="sm"
                        >
                            <FiDownload/>
                            Excel 다운로드
                        </Button>
                        {nextStatus && (
                            <Button
                                colorScheme="blue"
                                onClick={() => handleStatusChange(nextStatus)}
                                disabled={updateStatusMutation.isPending}
                            >
                                {nextStatus === 'approved' ? <FiCheck/> : <FiUpload/>}
                                {statusLabels[nextStatus]}로 변경
                            </Button>
                        )}
                    </HStack>
                </Flex>

                {/* 기본 정보 */}
                <Box bg="white" p={4} borderRadius="md" boxShadow="sm">
                    <SimpleGrid columns={{base: 1, md: 4}} gap={4}>
                        <VStack align="start">
                            <Text fontSize="sm" color="gray.600">기간</Text>
                            <Text fontWeight="medium">{schedule.year}년 {schedule.month}월</Text>
                        </VStack>
                        <VStack align="start">
                            <Text fontSize="sm" color="gray.600">기본 휴무일</Text>
                            <Text fontWeight="medium">{schedule.holidays}일</Text>
                        </VStack>
                        {schedule.holidays_over && schedule.holidays_over > 0 && (
                            <VStack align="start">
                                <Text fontSize="sm" color="gray.600">추가 휴무일</Text>
                                <Text fontWeight="medium">+{schedule.holidays_over}일</Text>
                            </VStack>
                        )}
                        <VStack align="start">
                            <Text fontSize="sm" color="gray.600">생성일</Text>
                            <Text fontWeight="medium">
                                {new Date(schedule.created_at).toLocaleDateString('ko-KR')}
                            </Text>
                        </VStack>
                    </SimpleGrid>
                </Box>

                {/* 뷰 전환에 따른 렌더링 */}
                {editMode ? (
                    <ScheduleEditor
                        schedule={schedule}
                        nurses={sortedNurses}
                        lastDaysShifts={lastDaysShifts?.data || []}
                        shiftRequestsByDate={shiftRequestsByDate}
                        onSave={async (updates) => {
                            await bulkUpdateMutation.mutateAsync({
                                scheduleId,
                                updates,
                            })
                        }}
                        onCancel={() => setEditMode(false)}
                    />
                ) : viewType === 'table' ? (
                    renderTableView()
                ) : (
                    <>
                        {/* 이전달 마지막 5일 */}
                        {prevMonthLastDays.length > 0 && (
                            <Box bg="white" p={4} borderRadius="md" boxShadow="sm" opacity={0.8}>
                                <Heading size="sm" mb={3} color="gray.600">
                                    이전달 마지막 5일 ({schedule.month === 1 ? 12 : schedule.month - 1}월)
                                </Heading>
                                <Grid templateColumns={`repeat(${prevMonthLastDays.length}, 1fr)`} gap={2}>
                                    {prevMonthLastDays.map((date) => {
                                        const prevMonth = schedule.month === 1 ? 12 : schedule.month - 1
                                        const prevYear = schedule.month === 1 ? schedule.year - 1 : schedule.year
                                        const dayOfWeek = new Date(prevYear, prevMonth - 1, date).getDay()
                                        const dayName = ['일', '월', '화', '수', '목', '금', '토'][dayOfWeek]
                                        const isWeekend = dayOfWeek === 0 || dayOfWeek === 6

                                        // 해당 날짜의 간호사별 근무 배정
                                        const assignments = Object.entries(lastDaysAssignments)
                                            .filter(([_, shifts]) => shifts[date.toString()])
                                            .map(([nurseId, shifts]) => {
                                                const nurse = nursesData?.data.find(n => n.id === nurseId)
                                                return {
                                                    nurseName: nurse?.name || '알 수 없음',
                                                    shiftType: shifts[date.toString()]
                                                }
                                            })

                                        return (
                                            <GridItem
                                                key={`prev-cal-${date}`}
                                                p={3}
                                                border="1px dashed"
                                                borderColor="gray.300"
                                                bg={isWeekend ? "red.100" : "gray.50"}
                                                borderRadius="md"
                                                minH="100px"
                                            >
                                                <VStack align="start" gap={1}>
                                                    <Text fontWeight="bold" fontSize="sm" color="gray.600">
                                                        {date}일 ({dayName})
                                                    </Text>
                                                    {assignments.slice(0, 4).map((assignment, idx) => (
                                                        <Text
                                                            key={idx}
                                                            fontSize="xs"
                                                            color={`${shiftColors[assignment.shiftType]}.600`}
                                                        >
                                                            {assignment.nurseName} ({shiftLabels[assignment.shiftType]})
                                                        </Text>
                                                    ))}
                                                    {assignments.length > 4 && (
                                                        <Text fontSize="xs" color="gray.500">
                                                            +{assignments.length - 4}명
                                                        </Text>
                                                    )}
                                                </VStack>
                                            </GridItem>
                                        )
                                    })}
                                </Grid>
                            </Box>
                        )}

                        {/* 월간 캘린더 */}
                        <Box bg="white" p={4} borderRadius="md" boxShadow="sm">
                            <Heading size="md" mb={4}>월간 캘린더</Heading>
                            <Grid templateColumns="repeat(7, 1fr)" gap={1}>
                                {/* 요일 헤더 */}
                                {['일', '월', '화', '수', '목', '금', '토'].map((day) => (
                                    <GridItem key={day} p={2} textAlign="center" fontWeight="bold" color="gray.600">
                                        {day}
                                    </GridItem>
                                ))}

                                {/* 빈 셀 (첫 주 시작 전) */}
                                {Array.from({length: firstDayOfWeek}, (_, i) => (
                                    <GridItem key={`empty-${i}`} p={2}/>
                                ))}

                                {/* 날짜 셀 */}
                                {Array.from({length: daysInMonth}, (_, i) => {
                                    const date = (i + 1).toString()
                                    const assignments = assignmentsByDate[date] || []
                                    const isSelected = selectedDate === date
                                    const hasShiftRequests = shiftRequestsByDate[date]?.length > 0

                                    return (
                                        <GridItem
                                            key={date}
                                            p={2}
                                            border="1px solid"
                                            borderColor={isSelected ? "blue.300" : "gray.200"}
                                            bg={isSelected ? "blue.50" : "white"}
                                            minH="80px"
                                            cursor="pointer"
                                            onClick={() => setSelectedDate(isSelected ? null : date)}
                                            _hover={{bg: "gray.50"}}
                                            position="relative"
                                        >
                                            <Text fontWeight="bold" mb={1}>{date}</Text>
                                            <VStack gap={0} align="start">
                                                {assignments.slice(0, 3).map((assignment, idx) => {
                                                    const nurse = nursesData?.data.find(n => n.id === assignment.nurse_id)
                                                    const hasRequest = shiftRequestsByDate[date]?.some(req =>
                                                        req.nurseId === assignment.nurse_id
                                                    )
                                                    return (
                                                        <Text
                                                            key={idx}
                                                            fontSize="xs"
                                                            color={`${shiftColors[assignment.shift_type as ShiftType]}.600`}
                                                            textDecoration={hasRequest ? "underline" : undefined}
                                                            textDecorationColor={hasRequest ? "orange.400" : undefined}
                                                            textDecorationThickness={hasRequest ? "2px" : undefined}
                                                        >
                                                            {nurse?.name || '알 수 없음'} ({shiftLabels[assignment.shift_type as ShiftType]})
                                                        </Text>
                                                    )
                                                })}
                                                {assignments.length > 3 && (
                                                    <Text fontSize="xs"
                                                          color="gray.500">+{assignments.length - 3}명</Text>
                                                )}
                                            </VStack>
                                            {hasShiftRequests && (
                                                <VStack
                                                    position="absolute"
                                                    top="2px"
                                                    right="2px"
                                                    gap={0}
                                                    align="end"
                                                >
                                                    {shiftRequestsByDate[date]?.slice(0, 2).map((req, idx) => (
                                                        <Text
                                                            key={idx}
                                                            fontSize="8px"
                                                            fontWeight="bold"
                                                            color="orange.600"
                                                            bg="orange.100"
                                                            px={1}
                                                            borderRadius="2px"
                                                            lineHeight="1.1"
                                                        >
                                                            {shiftLabels[req.shiftType]}
                                                        </Text>
                                                    ))}
                                                    {shiftRequestsByDate[date]?.length > 2 && (
                                                        <Text
                                                            fontSize="8px"
                                                            color="orange.600"
                                                            bg="orange.100"
                                                            px={1}
                                                            borderRadius="2px"
                                                            lineHeight="1.1"
                                                        >
                                                            +{shiftRequestsByDate[date].length - 2}
                                                        </Text>
                                                    )}
                                                </VStack>
                                            )}
                                        </GridItem>
                                    )
                                })}
                            </Grid>
                        </Box>

                        {/* 선택된 날짜의 상세 정보 */}
                        {selectedDate && assignmentsByDate[selectedDate] && (
                            <Box bg="white" p={4} borderRadius="md" boxShadow="sm">
                                <Heading size="md" mb={4}>{selectedDate}일 근무 배정</Heading>
                                <SimpleGrid columns={{base: 1, md: 2, lg: 4}} gap={4}>
                                    {['D', 'E', 'N', 'O'].map(shiftType => {
                                        const nurses = assignmentsByDate[selectedDate]
                                            .filter(a => a.shift_type === shiftType)
                                            .map(a => {
                                                const nurse = nursesData?.data.find(n => n.id === a.nurse_id)
                                                return nurse?.name || '알 수 없음'
                                            })

                                        return (
                                            <Box key={shiftType} p={3} border="1px solid" borderColor="gray.200"
                                                 borderRadius="md">
                                                <Badge colorScheme={shiftColors[shiftType as ShiftType]} mb={2}>
                                                    {shiftLabels[shiftType as ShiftType]}
                                                </Badge>
                                                <VStack align="start" gap={1}>
                                                    {nurses.length > 0 ? (
                                                        nurses.map((nurseName, idx) => (
                                                            <Text key={idx} fontSize="sm">{nurseName}</Text>
                                                        ))
                                                    ) : (
                                                        <Text fontSize="sm" color="gray.500">배정 없음</Text>
                                                    )}
                                                </VStack>
                                            </Box>
                                        )
                                    })}
                                </SimpleGrid>
                            </Box>
                        )}
                    </>
                )}

                {/* 간호사별 근무 통계 */}
                <Box bg="white" borderRadius="md" overflow="hidden" boxShadow="sm">
                    <Heading size="md" p={4} bg="gray.50">간호사별 근무 통계</Heading>
                    <Table.Root>
                        <Table.Header>
                            <Table.Row>
                                <Table.ColumnHeader>간호사</Table.ColumnHeader>
                                <Table.ColumnHeader>팀</Table.ColumnHeader>
                                <Table.ColumnHeader>주간</Table.ColumnHeader>
                                <Table.ColumnHeader>오후</Table.ColumnHeader>
                                <Table.ColumnHeader>밤</Table.ColumnHeader>
                                <Table.ColumnHeader>휴무</Table.ColumnHeader>
                                <Table.ColumnHeader>총 근무일</Table.ColumnHeader>
                            </Table.Row>
                        </Table.Header>
                        <Table.Body>
                            {nursesData?.data.map((nurse) => {
                                const stats = nurseStats[nurse.id] || {D: 0, E: 0, N: 0, O: 0}
                                const totalWorkDays = stats.D + stats.E + stats.N

                                return (
                                    <Table.Row key={nurse.id}>
                                        <Table.Cell>
                                            <VStack align="start" gap={0}>
                                                <Text fontWeight="medium">{nurse.name}</Text>
                                                <Text fontSize="sm" color="gray.600">
                                                    {nurse.experience}년차 • {nurse.role}
                                                </Text>
                                            </VStack>
                                        </Table.Cell>
                                        <Table.Cell>
                                            <Badge colorScheme="gray">{nurse.team}</Badge>
                                        </Table.Cell>
                                        <Table.Cell>
                                            <Badge colorScheme="blue">{stats.D}</Badge>
                                        </Table.Cell>
                                        <Table.Cell>
                                            <Badge colorScheme="orange">{stats.E}</Badge>
                                        </Table.Cell>
                                        <Table.Cell>
                                            <Badge colorScheme="purple">{stats.N}</Badge>
                                        </Table.Cell>
                                        <Table.Cell>
                                            <Badge colorScheme="gray">{stats.O}</Badge>
                                        </Table.Cell>
                                        <Table.Cell>
                                            <Text fontWeight="medium">{totalWorkDays}일</Text>
                                        </Table.Cell>
                                    </Table.Row>
                                )
                            })}
                        </Table.Body>
                    </Table.Root>
                </Box>

                {/* 안내 메시지 */}
                <Alert.Root status="info">
                    <FiInfo/>
                    <VStack align="start" gap={1}>
                        <Alert.Title>스케줄 정보</Alert.Title>
                        <Alert.Description>
                            • 테이블/캘린더 버튼으로 뷰를 전환할 수 있습니다.
                            • 테이블 뷰에서는 간호사별 월간 근무를 한눈에 확인할 수 있습니다.
                            • 캘린더 뷰에서는 날짜를 클릭하면 해당 날짜의 상세 근무 배정을 확인할 수 있습니다.
                            • 이전달 마지막 5일 근무가 회색으로 표시되어 연속성을 확인할 수 있습니다.
                            • 희망 근무는 노란색 외곽선 또는 밑줄로 표시됩니다.
                            • 상태 변경은 단계별로만 가능합니다 (초안 → 승인됨 → 게시됨).
                        </Alert.Description>
                    </VStack>
                </Alert.Root>
            </VStack>
        </Container>
    )
}
