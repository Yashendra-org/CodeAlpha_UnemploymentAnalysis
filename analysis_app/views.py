from pathlib import Path
from django.utils import timezone
from rest_framework import permissions, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response
from rest_framework.views import APIView

import main as analysis_pipeline
from .models import UnemploymentDataset
from .serializers import UnemploymentDatasetSerializer


class DatasetListCreateView(APIView):
    """Public GET listing; strict sign-in required for POST dataset uploads."""

    permission_classes = [permissions.IsAuthenticatedOrReadOnly]

    def get(self, request):
        qs = UnemploymentDataset.objects.select_related("owner").all()
        serializer = UnemploymentDatasetSerializer(qs, many=True)
        return Response({"datasets": serializer.data})

    def post(self, request):
        uploaded = request.FILES.get("csv_file")
        if not uploaded or not uploaded.name.lower().endswith(".csv"):
            return Response({"error": "Upload a valid .csv file."}, status=status.HTTP_400_BAD_REQUEST)

        name = (request.data.get("name") or Path(uploaded.name).stem).strip()[:160]
        record = UnemploymentDataset.objects.create(
            name=name,
            owner=request.user,
            csv_file=uploaded,
            status="awaiting_approval",
        )
        # Always run raw inspection first and pause before cleaning/analysis
        report = analysis_pipeline.inspect_csv(Path(record.csv_file.path))
        record.inspection_report = report
        record.save(update_fields=["inspection_report"])
        return Response(UnemploymentDatasetSerializer(record).data, status=status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([permissions.IsAuthenticated])
def approve_and_analyze_view(request, pk: int):
    """Owner-only approval gate that triggers cleaning, charts, and summary generation."""
    try:
        record = UnemploymentDataset.objects.get(pk=pk)
    except UnemploymentDataset.DoesNotExist:
        return Response({"error": "Dataset not found."}, status=status.HTTP_404_NOT_FOUND)

    if record.owner_id != request.user.id:
        return Response({"error": "Only the dataset owner may approve analysis."}, status=status.HTTP_403_FORBIDDEN)

    csv_path = Path(record.csv_file.path)
    cleaned_df, cleaning_log = analysis_pipeline.clean_files([csv_path])
    saved_charts = analysis_pipeline.save_charts(cleaned_df)
    summary = analysis_pipeline.build_summary_and_insights(cleaned_df, cleaning_log, saved_charts)

    record.analysis_summary = summary
    record.status = "analyzed"
    record.approved_at = timezone.now()
    record.save(update_fields=["analysis_summary", "status", "approved_at"])
    return Response(UnemploymentDatasetSerializer(record).data)
