import {Box, Heading, Table, Text, VStack} from '@chakra-ui/react'
import type {NursePublic, ScheduleWithAssignments, ShiftType} from '@/client'
import {EditableCell} from './EditableCell'

interface EditableScheduleTableProps {
    schedule: ScheduleWithAssignments
    nurses: NursePublic[]
    localAssignments: Map<string, {nurse_id: string; assignment_date: string; shift_type: ShiftType}>
    selectedCells: Set<string>
    changedCells: Set<string>
    lastDaysAssignments: Record<string, Record<string, ShiftType>>
    prevMonthLastDays: number[]
    shiftRequestsByDate: Record<string, Array<{nurseName: string; nurseId: string; shiftType: ShiftType}>>
    onCellClick: (nurseId: string, date: string, event: React.MouseEvent) => void
}

export function EditableScheduleTable({
    schedule,
    nurses,
    localAssignments,
    selectedCells,
    changedCells,
    lastDaysAssignments,
    prevMonthLastDays,
    shiftRequestsByDate,
    onCellClick,
}: EditableScheduleTableProps) {
    const year = schedule.year
    const month = schedule.month
    const daysInMonth = new Date(year, month, 0).getDate()

    // Helper function to get cell key
    const getCellKey = (nurseId: string, date: string) => `${nurseId}:${date}`

    // Helper function to get shift type for a nurse on a date
    const getShiftType = (nurseId: string, date: string): ShiftType | null => {
        const cellKey = getCellKey(nurseId, date)
        const localAssignment = localAssignments.get(cellKey)
        return localAssignment?.shift_type || null
    }

    return (
        <Box bg="white" borderRadius="md" overflow="hidden" boxShadow="sm">
            <Heading size="md" p={4} bg="gray.50">
                간호사별 월간 근무표 (편집 모드)
            </Heading>
            <Box overflowX="auto">
                <Table.Root>
                    <Table.Header>
                        <Table.Row>
                            <Table.ColumnHeader position="sticky" left={0} bg="white" zIndex={2} minW="150px">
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
                                        bg={isWeekend ? 'red.100' : 'gray.100'}
                                        opacity={0.7}
                                        borderStyle="dashed"
                                    >
                                        <VStack gap={0}>
                                            <Text fontSize="xs" color="gray.500">
                                                {['일', '월', '화', '수', '목', '금', '토'][dayOfWeek]}
                                            </Text>
                                            <Text fontSize="sm" fontWeight="bold" color="gray.600">
                                                {date}
                                            </Text>
                                            <Text fontSize="xs" color="gray.400">
                                                이전
                                            </Text>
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
                                        bg={isWeekend ? 'red.50' : 'white'}
                                    >
                                        <VStack gap={0}>
                                            <Text fontSize="xs" color="gray.600">
                                                {['일', '월', '화', '수', '목', '금', '토'][dayOfWeek]}
                                            </Text>
                                            <Text fontSize="sm" fontWeight="bold">
                                                {date}
                                            </Text>
                                        </VStack>
                                    </Table.ColumnHeader>
                                )
                            })}
                        </Table.Row>
                    </Table.Header>
                    <Table.Body>
                        {nurses.map((nurse) => (
                            <Table.Row key={nurse.id}>
                                <Table.Cell
                                    position="sticky"
                                    left={0}
                                    bg="white"
                                    zIndex={1}
                                    borderRight="1px solid"
                                    borderColor="gray.200"
                                >
                                    <VStack align="start" gap={0} py={2}>
                                        <Text fontWeight="medium" fontSize="sm">
                                            {nurse.name}
                                        </Text>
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
                                        <EditableCell
                                            key={`prev-${date}`}
                                            shiftType={shiftType || null}
                                            isSelected={false}
                                            isChanged={false}
                                            hasShiftRequest={false}
                                            isWeekend={isWeekend}
                                            isPreviousMonth={true}
                                            onClick={() => {}}
                                        />
                                    )
                                })}

                                {/* 현재달 셀 */}
                                {Array.from({length: daysInMonth}, (_, i) => {
                                    const date = (i + 1).toString()
                                    const dayOfWeek = new Date(year, month - 1, i + 1).getDay()
                                    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6
                                    const cellKey = getCellKey(nurse.id, date)
                                    const shiftType = getShiftType(nurse.id, date)
                                    const isSelected = selectedCells.has(cellKey)
                                    const isChanged = changedCells.has(cellKey)
                                    const shiftRequest = shiftRequestsByDate[date]?.find(
                                        (req) => req.nurseId === nurse.id
                                    )

                                    return (
                                        <EditableCell
                                            key={date}
                                            shiftType={shiftType}
                                            isSelected={isSelected}
                                            isChanged={isChanged}
                                            hasShiftRequest={!!shiftRequest}
                                            requestedShiftType={shiftRequest?.shiftType}
                                            isWeekend={isWeekend}
                                            isPreviousMonth={false}
                                            onClick={(e) => onCellClick(nurse.id, date, e)}
                                        />
                                    )
                                })}
                            </Table.Row>
                        ))}
                    </Table.Body>
                </Table.Root>
            </Box>
        </Box>
    )
}
