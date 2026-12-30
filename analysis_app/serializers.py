from rest_framework import serializers
from .models import UnemploymentDataset


class UnemploymentDatasetSerializer(serializers.ModelSerializer):
    owner_username = serializers.CharField(source="owner.username", read_only=True)

    class Meta:
        model = UnemploymentDataset
        fields = [
            "id",
            "name",
            "owner_username",
            "csv_file",
            "status",
            "inspection_report",
            "analysis_summary",
            "uploaded_at",
            "approved_at",
        ]
        read_only_fields = ["status", "inspection_report", "analysis_summary", "uploaded_at", "approved_at"]
