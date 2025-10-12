import {
  Alert,
  Badge,
  Box,
  Button,
  Container,
  Flex,
  Heading,
  HStack,
  SimpleGrid,
  Spinner,
  Text,
  useDisclosure,
  VStack,
} from "@chakra-ui/react"
import { createFileRoute } from "@tanstack/react-router"
import { useState } from "react"
import {
  FiAlertCircle,
  FiClock,
  FiDownload,
  FiInfo,
  FiTrash2,
  FiUpload,
  FiUser,
} from "react-icons/fi"
import {
  DialogBody,
  DialogCloseTrigger,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogRoot,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field } from "@/components/ui/field"
import { useNurses } from "@/hooks/useNurses"
import {
  useDeleteMonthPreviousShifts,
  useImportFromSchedule,
  usePreviousShifts,
  useUploadPreviousShiftsCsv,
} from "@/hooks/usePreviousShifts"
import { useSchedules } from "@/hooks/useSchedules"

export const Route = createFileRoute("/_layout/previous-shifts" as any)({
  component: PreviousShiftsPage,
})

// 근무 타입 한국어 매핑
const shiftTypeLabels = {
  D: "주간",
  E: "오후",
  N: "야간",
  O: "휴무",
} as const

// 근무 타입 색상 매핑
const shiftTypeColors = {
  D: "yellow",
  E: "orange",
  N: "purple",
  O: "gray",
} as const

function PreviousShiftsPage() {
  // 현재 날짜 정보
  const currentYear = new Date().getFullYear()
  const currentMonth = new Date().getMonth() + 1

  // 필터 상태
  const [filters, setFilters] = useState({
    year: currentYear,
    month: currentMonth,
  })

  // 모달 상태
  const {
    open: isImportOpen,
    onOpen: onImportOpen,
    onClose: onImportClose,
  } = useDisclosure()

  // CSV 업로드를 위한 상태
  const [selectedFile, setSelectedFile] = useState<File | null>(null)

  // API 호출
  const { data: shiftsData, isLoading, error } = usePreviousShifts(filters)
  const { data: schedulesData } = useSchedules()
  const { data: nursesData } = useNurses({ is_active: true })

  const importMutation = useImportFromSchedule()
  const deleteMonthMutation = useDeleteMonthPreviousShifts()
  const uploadCsvMutation = useUploadPreviousShiftsCsv()

  // 필터 변경 핸들러
  const handleFilterChange = (key: string, value: any) => {
    setFilters((prev) => ({ ...prev, [key]: value }))
  }

  // 스케줄에서 가져오기 핸들러
  const handleImportFromSchedule = async (scheduleId: string) => {
    try {
      await importMutation.mutateAsync(scheduleId)
      onImportClose()
    } catch (error) {
      console.error("Failed to import from schedule:", error)
    }
  }

  // 월별 삭제 핸들러
  const handleDeleteMonth = async () => {
    if (
      window.confirm(
        `${filters.year}년 ${filters.month}월의 모든 이전 근무 기록을 삭제하시겠습니까?`,
      )
    ) {
      try {
        await deleteMonthMutation.mutateAsync(filters)
      } catch (error) {
        console.error("Failed to delete month shifts:", error)
      }
    }
  }

  // CSV 파일 선택 핸들러
  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file && file.type === "text/csv") {
      setSelectedFile(file)
    } else {
      alert("CSV 파일만 선택할 수 있습니다.")
      event.target.value = ""
    }
  }

  // CSV 업로드 핸들러
  const handleUploadCsv = async () => {
    if (!selectedFile) {
      alert("파일을 선택해주세요.")
      return
    }

    try {
      await uploadCsvMutation.mutateAsync({
        year: filters.year,
        month: filters.month,
        file: selectedFile,
      })
      setSelectedFile(null)
      // 파일 input 리셋
      const fileInput = document.getElementById(
        "previous-csv-file-input",
      ) as HTMLInputElement
      if (fileInput) {
        fileInput.value = ""
      }
      alert("CSV 파일이 성공적으로 업로드되었습니다.")
    } catch (error) {
      console.error("Failed to upload CSV:", error)
    }
  }

  // 간호사별 근무 그룹화
  const groupedShifts =
    shiftsData?.data.reduce(
      (acc, shift) => {
        const nurse = nursesData?.data.find((n) => n.id === shift.nurse_id)
        const nurseName = nurse?.name || "알 수 없음"

        if (!acc[nurseName]) {
          acc[nurseName] = []
        }
        acc[nurseName].push(shift)
        return acc
      },
      {} as Record<string, typeof shiftsData.data>,
    ) || {}

  // 근무 타입별 통계
  const shiftStats =
    shiftsData?.data.reduce(
      (acc, shift) => {
        acc[shift.shift_type] = (acc[shift.shift_type] || 0) + 1
        return acc
      },
      {} as Record<string, number>,
    ) || {}

  if (error) {
    return (
      <Container maxW="7xl" py={8}>
        <Alert.Root status="error">
          <FiAlertCircle />
          <Alert.Description>
            이전 근무 기록을 불러오는 중 오류가 발생했습니다.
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
            <FiClock size={24} />
            <Heading size="lg">이전달 근무 설정</Heading>
          </HStack>
          <HStack gap={2}>
            <input
              id="previous-csv-file-input"
              type="file"
              accept=".csv"
              onChange={handleFileSelect}
              style={{ display: "none" }}
            />
            <Button
              colorScheme="green"
              onClick={() =>
                document.getElementById("previous-csv-file-input")?.click()
              }
            >
              <FiUpload />
              {selectedFile ? selectedFile.name : "CSV 선택"}
            </Button>
            {selectedFile && (
              <Button
                colorScheme="blue"
                onClick={handleUploadCsv}
                disabled={uploadCsvMutation.isPending}
              >
                {uploadCsvMutation.isPending ? "업로드 중..." : "업로드"}
              </Button>
            )}
            <Button colorScheme="blue" onClick={onImportOpen}>
              <FiDownload />
              스케줄에서 가져오기
            </Button>
            <Button
              variant="outline"
              onClick={handleDeleteMonth}
              disabled={
                deleteMonthMutation.isPending || !shiftsData?.data.length
              }
            >
              <FiTrash2 />
              월별 삭제
            </Button>
          </HStack>
        </Flex>

        {/* 설명 */}
        <Alert.Root status="info">
          <FiInfo />
          <Alert.Description>
            이전달 근무 기록을 관리합니다. 스케줄 생성 시 연속성 제약조건에
            활용됩니다.
          </Alert.Description>
        </Alert.Root>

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
                {Array.from({ length: 5 }, (_, i) => currentYear - 2 + i).map(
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
                {Array.from({ length: 12 }, (_, i) => i + 1).map((month) => (
                  <option key={month} value={month}>
                    {month}월
                  </option>
                ))}
              </select>
            </Field>
          </HStack>
        </Box>

        {/* 통계 정보 */}
        {shiftsData && shiftsData.data.length > 0 && (
          <Box bg="white" p={4} borderRadius="md" boxShadow="sm">
            <VStack gap={4} align="stretch">
              <Heading size="sm">근무 현황 요약</Heading>
              <HStack gap={6} wrap="wrap">
                <VStack>
                  <Text fontSize="2xl" fontWeight="bold">
                    {shiftsData.count}
                  </Text>
                  <Text fontSize="sm" color="gray.600">
                    총 근무
                  </Text>
                </VStack>
                <VStack>
                  <Text fontSize="2xl" fontWeight="bold" color="blue.500">
                    {Object.keys(groupedShifts).length}
                  </Text>
                  <Text fontSize="sm" color="gray.600">
                    참여 간호사
                  </Text>
                </VStack>
                {Object.entries(shiftStats).map(([type, count]) => (
                  <VStack key={type}>
                    <Text
                      fontSize="2xl"
                      fontWeight="bold"
                      color={`${shiftTypeColors[type as keyof typeof shiftTypeColors]}.500`}
                    >
                      {count}
                    </Text>
                    <Text fontSize="sm" color="gray.600">
                      {shiftTypeLabels[type as keyof typeof shiftTypeLabels]}
                    </Text>
                  </VStack>
                ))}
              </HStack>
            </VStack>
          </Box>
        )}

        {/* 근무 기록 목록 */}
        <Box bg="white" borderRadius="md" overflow="hidden" boxShadow="sm">
          {isLoading ? (
            <Flex justify="center" p={8}>
              <Spinner size="lg" />
            </Flex>
          ) : !shiftsData?.data.length ? (
            <VStack py={8} gap={4}>
              <Text color="gray.500">이전 근무 기록이 없습니다.</Text>
              <Text fontSize="sm" color="gray.400">
                스케줄에서 가져오기 기능을 사용해보세요.
              </Text>
            </VStack>
          ) : (
            <VStack gap={4} p={6}>
              {Object.entries(groupedShifts).map(([nurseName, shifts]) => (
                <Box
                  key={nurseName}
                  w="full"
                  p={4}
                  border="1px solid"
                  borderColor="gray.200"
                  borderRadius="md"
                >
                  <VStack gap={3} align="stretch">
                    <HStack justifyContent="space-between">
                      <HStack gap={2}>
                        <FiUser />
                        <Heading size="sm">{nurseName}</Heading>
                        <Badge colorScheme="blue">{shifts.length}일</Badge>
                      </HStack>
                    </HStack>
                    <SimpleGrid columns={{ base: 3, md: 5, lg: 7 }} gap={2}>
                      {shifts
                        .sort(
                          (a, b) =>
                            new Date(a.shift_date).getTime() -
                            new Date(b.shift_date).getTime(),
                        )
                        .map((shift) => (
                          <Flex
                            key={shift.id}
                            direction="column"
                            align="center"
                            p={2}
                            bg="gray.50"
                            borderRadius="md"
                            fontSize="sm"
                          >
                            <Text fontWeight="medium">
                              {new Date(shift.shift_date).toLocaleDateString(
                                "ko-KR",
                                {
                                  month: "short",
                                  day: "numeric",
                                },
                              )}
                            </Text>
                            <Badge
                              size="sm"
                              colorScheme={
                                shiftTypeColors[
                                  shift.shift_type as keyof typeof shiftTypeColors
                                ]
                              }
                            >
                              {
                                shiftTypeLabels[
                                  shift.shift_type as keyof typeof shiftTypeLabels
                                ]
                              }
                            </Badge>
                          </Flex>
                        ))}
                    </SimpleGrid>
                  </VStack>
                </Box>
              ))}
            </VStack>
          )}
        </Box>

        {/* 도움말 */}
        <Box bg="blue.50" p={4} borderRadius="md">
          <Heading size="sm" mb={2}>
            사용 안내
          </Heading>
          <VStack align="start" gap={1} fontSize="sm">
            <Text>
              • 이전달 근무 기록은 스케줄 생성 시 연속성 제약조건에 활용됩니다.
            </Text>
            <Text>
              • 기존 스케줄에서 데이터를 가져와 자동으로 입력할 수 있습니다.
            </Text>
            <Text>• 야간 근무 후 휴식일 등의 제약조건 검증에 중요합니다.</Text>
            <Text>
              • 월별로 데이터를 관리하여 정확한 스케줄링을 지원합니다.
            </Text>
            <Text>
              • CSV 파일로 대량 업로드가 가능합니다. (형식: 간호사명, 날짜,
              근무타입)
            </Text>
          </VStack>
        </Box>

        {/* 스케줄에서 가져오기 모달 */}
        <DialogRoot
          open={isImportOpen}
          onOpenChange={(e) => (e.open ? onImportOpen() : onImportClose())}
          size="lg"
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>스케줄에서 가져오기</DialogTitle>
              <DialogCloseTrigger />
            </DialogHeader>
            <DialogBody>
              <VStack gap={4} align="stretch">
                <Text>
                  기존 스케줄을 선택하여 이전 근무 기록으로 가져옵니다.
                </Text>

                {schedulesData?.data.length ? (
                  <VStack gap={2} align="stretch" maxH="400px" overflowY="auto">
                    {schedulesData.data
                      .filter((schedule) => schedule.status === "published")
                      .map((schedule) => (
                        <Flex
                          key={schedule.id}
                          justify="space-between"
                          align="center"
                          p={3}
                          border="1px solid"
                          borderColor="gray.200"
                          borderRadius="md"
                          _hover={{ bg: "gray.50" }}
                        >
                          <VStack align="start" gap={0}>
                            <Text fontWeight="medium">
                              {schedule.year}년 {schedule.month}월
                            </Text>
                            <Text fontSize="sm" color="gray.600">
                              휴무일: {schedule.holidays}일
                              {schedule.holidays_over &&
                                ` (+${schedule.holidays_over}일)`}
                            </Text>
                          </VStack>
                          <Button
                            size="sm"
                            colorScheme="blue"
                            onClick={() =>
                              handleImportFromSchedule(schedule.id)
                            }
                            disabled={importMutation.isPending}
                          >
                            가져오기
                          </Button>
                        </Flex>
                      ))}
                  </VStack>
                ) : (
                  <Text color="gray.500" textAlign="center" py={8}>
                    가져올 수 있는 게시된 스케줄이 없습니다.
                  </Text>
                )}
              </VStack>
            </DialogBody>
            <DialogFooter>
              <Button onClick={onImportClose}>닫기</Button>
            </DialogFooter>
          </DialogContent>
        </DialogRoot>
      </VStack>
    </Container>
  )
}
