import {
  Alert,
  Badge,
  Box,
  Button,
  Container,
  Flex,
  Heading,
  HStack,
  Input,
  SimpleGrid,
  Spinner,
  Text,
  VStack,
} from "@chakra-ui/react"
import { createFileRoute } from "@tanstack/react-router"
import { useState } from "react"
import {
  FiAlertCircle,
  FiHeart,
  FiInfo,
  FiPlus,
  FiTrash2,
  FiUpload,
  FiUser,
} from "react-icons/fi"
import { Field } from "@/components/ui/field"
import { useNurses } from "@/hooks/useNurses"
import {
  useBulkCreateShiftRequests,
  useDeleteMonthShiftRequests,
  useDeleteShiftRequest,
  useShiftRequests,
  useUploadShiftRequestsCsv,
} from "@/hooks/useShiftRequests"

export const Route = createFileRoute("/_layout/shift-requests" as any)({
  component: ShiftRequestsPage,
})

function ShiftRequestsPage() {
  // 현재 날짜 정보 (기본값: 다음 달)
  const today = new Date()
  const nextMonth = new Date(today.getFullYear(), today.getMonth() + 1, 1)
  const currentYear = nextMonth.getFullYear()
  const currentMonth = nextMonth.getMonth() + 1

  // 필터 상태
  const [filters, setFilters] = useState({
    year: currentYear,
    month: currentMonth,
    nurseId: "",
  })

  // 새 요청 추가를 위한 상태
  const [newRequest, setNewRequest] = useState({
    nurseId: "",
    requestDate: "",
    shiftType: "O" as "D" | "E" | "N" | "O",
  })

  // 배치 저장을 위한 대기 중인 요청 목록
  const [pendingRequests, setPendingRequests] = useState<
    Array<{
      nurseId: string
      nurseName: string
      requestDate: string
      shiftType: "D" | "E" | "N" | "O"
    }>
  >([])

  // CSV 업로드를 위한 상태
  const [selectedFile, setSelectedFile] = useState<File | null>(null)

  // API 호출
  const {
    data: requestsData,
    isLoading,
    error,
  } = useShiftRequests({
    year: filters.year,
    month: filters.month,
    nurseId: filters.nurseId || undefined,
  })

  const { data: nursesData } = useNurses({ is_active: true })

  const deleteMutation = useDeleteShiftRequest()
  const deleteMonthMutation = useDeleteMonthShiftRequests()
  const uploadCsvMutation = useUploadShiftRequestsCsv()
  const bulkCreateMutation = useBulkCreateShiftRequests()

  // 필터 변경 핸들러
  const handleFilterChange = (key: string, value: any) => {
    setFilters((prev) => ({ ...prev, [key]: value }))
  }

  // 대기 목록에 요청 추가 핸들러
  const handleAddToPending = () => {
    if (!newRequest.nurseId || !newRequest.requestDate) {
      alert("간호사와 날짜를 모두 선택해주세요.")
      return
    }

    const nurse = nursesData?.data.find((n) => n.id === newRequest.nurseId)
    if (!nurse) {
      alert("간호사 정보를 찾을 수 없습니다.")
      return
    }

    setPendingRequests((prev) => [
      ...prev,
      {
        nurseId: newRequest.nurseId,
        nurseName: nurse.name,
        requestDate: newRequest.requestDate,
        shiftType: newRequest.shiftType,
      },
    ])
    // 간호사는 유지하고 날짜만 초기화
    setNewRequest((prev) => ({ ...prev, requestDate: "", shiftType: "O" }))
  }

  // 대기 목록에서 요청 제거
  const handleRemoveFromPending = (index: number) => {
    setPendingRequests((prev) => prev.filter((_, i) => i !== index))
  }

  // 일괄 저장 핸들러
  const handleBulkSave = async () => {
    if (pendingRequests.length === 0) {
      alert("저장할 요청이 없습니다.")
      return
    }

    try {
      await bulkCreateMutation.mutateAsync({
        requests: pendingRequests.map((req) => ({
          nurse_id: req.nurseId,
          request_date: req.requestDate,
          shift_type: req.shiftType,
        })),
      })
      setPendingRequests([])
      alert(`${pendingRequests.length}건의 요청이 저장되었습니다.`)
    } catch (error) {
      console.error("Failed to bulk create shift requests:", error)
    }
  }

  // 요청 삭제 핸들러
  const handleDeleteRequest = async (requestId: string) => {
    if (window.confirm("이 희망근무 요청을 삭제하시겠습니까?")) {
      try {
        await deleteMutation.mutateAsync(requestId)
      } catch (error) {
        console.error("Failed to delete shift request:", error)
      }
    }
  }

  // 월별 일괄 삭제 핸들러
  const handleDeleteMonth = async () => {
    if (
      window.confirm(
        `${filters.year}년 ${filters.month}월의 모든 희망근무 요청을 삭제하시겠습니까?`,
      )
    ) {
      try {
        await deleteMonthMutation.mutateAsync({
          year: filters.year,
          month: filters.month,
          nurseId: filters.nurseId || undefined,
        })
      } catch (error) {
        console.error("Failed to delete month requests:", error)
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
        "csv-file-input",
      ) as HTMLInputElement
      if (fileInput) {
        fileInput.value = ""
      }
      alert("CSV 파일이 성공적으로 업로드되었습니다.")
    } catch (error) {
      console.error("Failed to upload CSV:", error)
    }
  }

  // 간호사별 요청 그룹화
  const groupedRequests =
    requestsData?.data.reduce(
      (acc, request) => {
        const nurse = nursesData?.data.find((n) => n.id === request.nurse_id)
        const nurseName = nurse?.name || "알 수 없음"

        if (!acc[nurseName]) {
          acc[nurseName] = []
        }
        acc[nurseName].push(request)
        return acc
      },
      {} as Record<string, typeof requestsData.data>,
    ) || {}

  if (error) {
    return (
      <Container maxW="7xl" py={8}>
        <Alert.Root status="error">
          <FiAlertCircle />
          <Alert.Description>
            희망근무 요청 목록을 불러오는 중 오류가 발생했습니다.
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
            <FiHeart size={24} />
            <Heading size="lg">희망근무 설정</Heading>
          </HStack>
          <HStack gap={2}>
            <input
              id="csv-file-input"
              type="file"
              accept=".csv"
              onChange={handleFileSelect}
              style={{ display: "none" }}
            />
            <Button
              colorScheme="green"
              onClick={() => document.getElementById("csv-file-input")?.click()}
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
            <Button
              variant="outline"
              onClick={handleDeleteMonth}
              disabled={
                deleteMonthMutation.isPending || !requestsData?.data.length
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
            간호사들의 희망 휴무일을 관리합니다. 스케줄 생성 시 이 데이터가
            자동으로 반영됩니다.
          </Alert.Description>
        </Alert.Root>

        {/* 필터 및 새 요청 추가 */}
        <Box bg="white" p={6} borderRadius="md" boxShadow="sm">
          <VStack gap={4}>
            {/* 필터 */}
            <HStack gap={4} wrap="wrap" w="full">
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

              <Field label="간호사 필터" w="200px">
                <select
                  value={filters.nurseId}
                  onChange={(e) =>
                    handleFilterChange("nurseId", e.target.value)
                  }
                  style={{
                    padding: "8px",
                    borderRadius: "4px",
                    border: "1px solid #ccc",
                    width: "100%",
                  }}
                >
                  <option value="">전체</option>
                  {nursesData?.data.map((nurse) => (
                    <option key={nurse.id} value={nurse.id}>
                      {nurse.name}
                    </option>
                  ))}
                </select>
              </Field>
            </HStack>

            {/* 새 요청 추가 */}
            <Box w="full" p={4} bg="gray.50" borderRadius="md">
              <Heading size="sm" mb={3}>
                새 희망근무 요청 추가
              </Heading>
              <HStack gap={4}>
                <Field label="간호사" flex="1">
                  <select
                    value={newRequest.nurseId}
                    onChange={(e) =>
                      setNewRequest((prev) => ({
                        ...prev,
                        nurseId: e.target.value,
                      }))
                    }
                    style={{
                      padding: "8px",
                      borderRadius: "4px",
                      border: "1px solid #ccc",
                      width: "100%",
                    }}
                  >
                    <option value="">간호사 선택</option>
                    {nursesData?.data.map((nurse) => (
                      <option key={nurse.id} value={nurse.id}>
                        {nurse.name}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field label="희망 날짜" flex="1">
                  <Input
                    type="date"
                    value={newRequest.requestDate}
                    onChange={(e) =>
                      setNewRequest((prev) => ({
                        ...prev,
                        requestDate: e.target.value,
                      }))
                    }
                    min={`${currentYear}-${String(currentMonth).padStart(2, "0")}-01`}
                  />
                </Field>

                <Field label="근무 타입" w="120px">
                  <select
                    value={newRequest.shiftType}
                    onChange={(e) =>
                      setNewRequest((prev) => ({
                        ...prev,
                        shiftType: e.target.value as "D" | "E" | "N" | "O",
                      }))
                    }
                    style={{
                      padding: "8px",
                      borderRadius: "4px",
                      border: "1px solid #ccc",
                      width: "100%",
                    }}
                  >
                    <option value="O">휴무 (O)</option>
                    <option value="D">데이 (D)</option>
                    <option value="E">이브닝 (E)</option>
                    <option value="N">나이트 (N)</option>
                  </select>
                </Field>

                <Button
                  colorScheme="blue"
                  onClick={handleAddToPending}
                  alignSelf="end"
                >
                  <FiPlus />
                  추가
                </Button>
              </HStack>

              {/* 대기 중인 요청 목록 */}
              {pendingRequests.length > 0 && (
                <Box
                  mt={4}
                  p={3}
                  bg="white"
                  borderRadius="md"
                  border="1px solid"
                  borderColor="blue.200"
                >
                  <HStack justifyContent="space-between" mb={2}>
                    <Heading size="xs">
                      저장 대기 중 ({pendingRequests.length}건)
                    </Heading>
                    <Button
                      size="sm"
                      colorScheme="green"
                      onClick={handleBulkSave}
                      disabled={bulkCreateMutation.isPending}
                    >
                      {bulkCreateMutation.isPending
                        ? "저장 중..."
                        : "일괄 저장"}
                    </Button>
                  </HStack>
                  <VStack gap={1} align="stretch">
                    {pendingRequests.map((req, index) => (
                      <Flex
                        key={index}
                        justify="space-between"
                        align="center"
                        fontSize="sm"
                        p={2}
                        bg="gray.50"
                        borderRadius="sm"
                      >
                        <Text>
                          {req.nurseName} -{" "}
                          {new Date(req.requestDate).toLocaleDateString(
                            "ko-KR",
                          )}{" "}
                          -{" "}
                          {req.shiftType === "O"
                            ? "휴무"
                            : req.shiftType === "D"
                              ? "데이"
                              : req.shiftType === "E"
                                ? "이브닝"
                                : "나이트"}
                        </Text>
                        <Button
                          size="xs"
                          variant="ghost"
                          color="red.500"
                          onClick={() => handleRemoveFromPending(index)}
                        >
                          <FiTrash2 size={12} />
                        </Button>
                      </Flex>
                    ))}
                  </VStack>
                </Box>
              )}
            </Box>
          </VStack>
        </Box>

        {/* 요청 목록 */}
        <Box bg="white" borderRadius="md" overflow="hidden" boxShadow="sm">
          {isLoading ? (
            <Flex justify="center" p={8}>
              <Spinner size="lg" />
            </Flex>
          ) : !requestsData?.data.length ? (
            <VStack py={8} gap={4}>
              <Text color="gray.500">희망근무 요청이 없습니다.</Text>
              <Text fontSize="sm" color="gray.400">
                위의 폼을 사용하여 새 요청을 추가해보세요.
              </Text>
            </VStack>
          ) : (
            <VStack gap={4} p={6}>
              {Object.entries(groupedRequests).map(([nurseName, requests]) => (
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
                        <Badge colorScheme="blue">{requests.length}건</Badge>
                      </HStack>
                    </HStack>
                    <SimpleGrid columns={{ base: 2, md: 4, lg: 6 }} gap={2}>
                      {requests
                        .sort(
                          (a, b) =>
                            new Date(a.request_date).getTime() -
                            new Date(b.request_date).getTime(),
                        )
                        .map((request) => (
                          <Flex
                            key={request.id}
                            justify="space-between"
                            align="center"
                            p={2}
                            bg="gray.50"
                            borderRadius="md"
                            fontSize="sm"
                          >
                            <Text>
                              {new Date(
                                request.request_date,
                              ).toLocaleDateString("ko-KR", {
                                month: "short",
                                day: "numeric",
                              })}
                            </Text>
                            <Button
                              size="xs"
                              variant="ghost"
                              color="red.500"
                              onClick={() => handleDeleteRequest(request.id)}
                              disabled={deleteMutation.isPending}
                            >
                              <FiTrash2 size={12} />
                            </Button>
                          </Flex>
                        ))}
                    </SimpleGrid>
                  </VStack>
                </Box>
              ))}
            </VStack>
          )}
        </Box>

        {/* 통계 정보 */}
        {requestsData && requestsData.data.length > 0 && (
          <Box bg="white" p={4} borderRadius="md" boxShadow="sm">
            <HStack gap={6}>
              <VStack>
                <Text fontSize="2xl" fontWeight="bold">
                  {requestsData.count}
                </Text>
                <Text fontSize="sm" color="gray.600">
                  총 요청
                </Text>
              </VStack>
              <VStack>
                <Text fontSize="2xl" fontWeight="bold" color="blue.500">
                  {Object.keys(groupedRequests).length}
                </Text>
                <Text fontSize="sm" color="gray.600">
                  참여 간호사
                </Text>
              </VStack>
              <VStack>
                <Text fontSize="2xl" fontWeight="bold" color="green.500">
                  {Math.round(
                    (requestsData.count / Object.keys(groupedRequests).length) *
                      10,
                  ) / 10}
                </Text>
                <Text fontSize="sm" color="gray.600">
                  평균 요청/인
                </Text>
              </VStack>
            </HStack>
          </Box>
        )}

        {/* 도움말 */}
        <Box bg="blue.50" p={4} borderRadius="md">
          <Heading size="sm" mb={2}>
            사용 안내
          </Heading>
          <VStack align="start" gap={1} fontSize="sm">
            <Text>
              • 근무 타입: 휴무(O), 데이(D), 이브닝(E), 나이트(N) 중 선택
              가능합니다.
            </Text>
            <Text>
              • 여러 요청을 추가한 후 '일괄 저장' 버튼으로 한 번에 저장할 수
              있습니다.
            </Text>
            <Text>• 스케줄 생성 시 이 요청들이 자동으로 반영됩니다.</Text>
            <Text>• 간호사별로 필터링하여 개별 관리가 가능합니다.</Text>
            <Text>
              • 월별 일괄 삭제로 새로운 월의 요청을 준비할 수 있습니다.
            </Text>
            <Text>
              • CSV 파일로 대량 업로드가 가능합니다. (형식: 간호사명, 날짜)
            </Text>
          </VStack>
        </Box>
      </VStack>
    </Container>
  )
}
